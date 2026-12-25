"""Merchant spreadsheet uploads and product image previews."""
import asyncio
import base64
import csv
import hashlib
import hmac
import io
import ipaddress
import json
import os
import secrets
import re
import socket
import time
import zipfile
from collections import OrderedDict
from contextlib import closing
from datetime import date, datetime, timedelta
from urllib.parse import urlsplit, quote, urlencode
from zoneinfo import ZoneInfo

import urllib3
from fastapi import HTTPException, Request
from lxml import etree
from PIL import Image, ImageOps

from findzia_listing_phone import verified

ZONES = dict(kw='Asia/Kuwait', sa='Asia/Riyadh', ae='Asia/Dubai', qa='Asia/Qatar', bh='Asia/Bahrain',
             om='Asia/Muscat', us='America/New_York', gb='Europe/London', de='Europe/Berlin',
             fr='Europe/Paris', it='Europe/Rome', es='Europe/Madrid', nl='Europe/Amsterdam',
             ca='America/Toronto', au='Australia/Sydney', jp='Asia/Tokyo', kr='Asia/Seoul',
             **{'in':'Asia/Kolkata'}, tr='Europe/Istanbul', sg='Asia/Singapore', eg='Africa/Cairo',
             br='America/Sao_Paulo', mx='America/Mexico_City')


def expiry(value, country):
    if value == '':
        return 0
    try:
        if not isinstance(value, str) or not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
            raise ValueError()
        day = date.fromisoformat(value)
        stamp = int(datetime.combine(day + timedelta(days=1), datetime.min.time(),
                                     tzinfo=ZoneInfo(ZONES[country])).timestamp())
        if stamp <= time.time():
            raise ValueError()
        return stamp
    except (ValueError, OverflowError, KeyError):
        raise HTTPException(422, 'offer_date') from None


def external(url):
    if not isinstance(url, str) or len(url)>2048 or any(ord(c)<33 or c=='\\' for c in url):
        raise ValueError()
    u=urlsplit(url)
    if u.scheme!='https' or not u.hostname or u.username is not None or u.port not in (None,443):
        raise ValueError()
    host=u.hostname.encode('idna').decode()
    if not re.fullmatch(r'[a-z0-9.-]+\.[a-z]{2,63}',host):
        raise ValueError()
    return host,(u.path or '/')+('?' + u.query if u.query else '')


def download_image(url):
    host,path=external(url)
    # Resolve once, connect to that exact public IP, verify the original TLS name.
    ips=[r[4][0] for r in socket.getaddrinfo(host,443,socket.AF_INET,socket.SOCK_STREAM)]
    if not ips or not all(ipaddress.ip_address(ip).is_global and not ipaddress.ip_address(ip).is_multicast for ip in ips):
        raise ValueError()
    limit=6_000_000
    path=quote(path,safe="/%:;?@!$&'()*+,=-._~[]")
    with urllib3.HTTPSConnectionPool(ips[0],port=443,server_hostname=host,assert_hostname=host,
                                      cert_reqs='CERT_REQUIRED') as pool:
        r=pool.urlopen('GET',path,headers={'Host':host,'Accept':'image/*',
                       'Accept-Encoding':'identity','User-Agent':'Findzia-Image-Import/1.0'},
                       redirect=False,retries=False,preload_content=False,decode_content=False,
                       timeout=urllib3.Timeout(connect=4,read=6))
        try:
            mime=r.headers.get('Content-Type','').lower().split(';')[0].strip()
            encoding=r.headers.get('Content-Encoding','identity').lower()
            if r.status!=200 or not mime.startswith('image/') or encoding!='identity':
                raise ValueError()
            if int(r.headers.get('Content-Length','0'))>limit:
                raise ValueError()
            body=bytearray()
            deadline=time.monotonic()+10
            for piece in r.stream(65536,decode_content=False):
                body.extend(piece)
                if len(body)>limit or time.monotonic()>deadline:
                    raise ValueError()
            return bytes(body)
        finally:
            r.close()


def image_data(url):
    with Image.open(io.BytesIO(download_image(url))) as im:
        if im.format not in ('JPEG','WEBP','PNG','HEIC','HEIF') or im.width*im.height>20_000_000:
            raise ValueError()
        im=ImageOps.exif_transpose(im)
        im.thumbnail((1100,1100))
        out=io.BytesIO()
        im.convert('RGB').save(out,format='JPEG',quality=78)
        return base64.b64encode(out.getvalue()).decode('ascii')


def workbook(raw):
    # Read plain cell values in the first sheet. No formulas, macros or external links.
    with zipfile.ZipFile(io.BytesIO(raw)) as book:
        if len(book.infolist())>500:
            raise ValueError()
        def xml(name):
            with book.open(name) as f:
                data=f.read(3_000_001)
            if len(data)>3_000_000 or b'<!DOCTYPE' in data:
                raise ValueError()
            return etree.fromstring(data,etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))
        def text(cell):
            return ''.join(t.text or '' for t in cell.iter('{*}t'))[:2048]
        strings=[]
        if 'xl/sharedStrings.xml' in book.namelist():
            strings=[text(si) for si in xml('xl/sharedStrings.xml').iter('{*}si')]
        for row in xml('xl/worksheets/sheet1.xml').iter('{*}row'):
            fields=['']*128
            for cell in row.iter('{*}c'):
                m=re.match('[A-Z]{1,3}',cell.get('r',''))
                if not m or cell.find('{*}f') is not None:
                    continue
                pos=0
                for c in m.group():
                    pos=26*pos+ord(c)-64
                if pos>len(fields):
                    continue
                value=cell.findtext('{*}v','')
                if cell.get('t')=='s':
                    value=strings[int(value)]
                if cell.get('t')=='inlineStr':
                    value=text(cell)
                fields[pos-1]=value
            yield fields


def spreadsheet(encoded):
    raw=base64.b64decode(encoded,validate=True)
    xlsx=raw.startswith(b'PK')
    if xlsx:
        rows=workbook(raw)
    else:
        text=raw.decode('utf-8-sig')
        header=text.splitlines()[0]
        rows=csv.reader(io.StringIO(text),delimiter=max(',;\t',key=header.count))
    header=[x.strip().casefold().replace('_',' ') for x in next(rows)]
    def column(*names):
        return next((header.index(k) for k in names if k in header),None)
    cols=dict(title=column('title','product name','name','المنتج','الاسم','اسم المنتج','العنوان'),
              price=column('price','variant price','regular price','السعر'),
              image=column('image url','image','image src','photo','الصورة','رابط الصورة'),
              description=column('description','الوصف'),currency=column('currency','العملة'),
              offer_until=column('offer until','end date','تاريخ الانتهاء','انتهاء العرض'))
    if cols['price'] is None or cols['image'] is None:
        raise ValueError()
    items=[]
    for row in rows:
        item={k:row[n].strip()[:2048] if n is not None and n<len(row) else '' for k,n in cols.items()}
        # Excel often serializes a calendar date as a number of days.
        if xlsx and re.fullmatch(r'[0-9]{4,6}(?:\.0+)?',item['offer_until']):
            item['offer_until']=(date(1899,12,30)+timedelta(days=int(float(item['offer_until'])))).isoformat()
        if not any(item.values()):
            continue
        if len(items)>=100:
            raise HTTPException(422,'batch_limit')
        items.append(item)
    if not items:
        raise ValueError()
    return items


# One-time, read-only Instagram Login. Never store access tokens or return them to the browser.
def ig_settings(origin):
    client=os.getenv('FINDZIA_INSTAGRAM_APP_ID','').strip()
    secret=os.getenv('FINDZIA_INSTAGRAM_APP_SECRET','').strip()
    if origin not in ('https://findzia.com','https://www.findzia.com') or not client.isdigit() or not secret:
        return None
    return dict(client_id=client,client_secret=secret,redirect_uri=origin+'/instagram/callback')


IG_GRAPH='https://graph.instagram.com/v27.0'


def ig_request(url, *, fields=None, token=None, secret=None):
    # Only log fixed categories and numbers. Provider messages can contain tokens.
    operation='exchange' if fields else ('feed' if '/media?' in url else 'profile')
    headers={'Accept':'application/json'}
    if token:
        if urlsplit(url).netloc!='graph.instagram.com' or not url.startswith('https://'):
            raise ValueError()
        headers['Authorization']='Bearer '+token
    with urllib3.PoolManager(cert_reqs='CERT_REQUIRED') as pool:
        def send(target, auth_headers):
            try:
                response=pool.request('POST' if fields else 'GET',target,fields=fields,headers=auth_headers,
                                      retries=False,redirect=False,timeout=urllib3.Timeout(connect=3,read=6))
            except Exception:
                print('instagram_request',operation,'transport_error',flush=True)
                raise ValueError() from None
            try:
                body=json.loads(response.data) if len(response.data)<=3_000_000 else None
            except (ValueError,TypeError):
                body=None
            return response.status,body if isinstance(body,dict) else {}

        status,body=send(url,headers)
        # Never retry a code exchange. Some Graph endpoints expect access_token
        # as a parameter, and some app configurations also require a proof.
        if token and status in (400,401):
            query={'access_token':token}
            error=body.get('error')
            if secret and isinstance(error,dict) and 'appsecret_proof' in str(error.get('message')).lower():
                query['appsecret_proof']=hmac.new(secret.encode(),token.encode(),'sha256').hexdigest()
            status,body=send(url+('&' if '?' in url else '?')+urlencode(query),{'Accept':'application/json'})
        if status!=200 or not body or 'error' in body:
            error=body.get('error')
            error=error if isinstance(error,dict) else {}
            code,sub=error.get('code'),error.get('error_subcode')
            message=str(error.get('message','')).lower()
            reason=next((tag for key,tag in (
                ('appsecret_proof','proof'),('unsupported get','unsupported_get'),
                ('unsupported request','unsupported_method'),('nonexisting field','field'),
                ('permission','permission'),('access token','token'),
                ('developer role','role'),('parameter','parameter')) if key in message),'other')
            print('instagram_request',operation,'status',status,'provider_code',code if type(code)==int else '-',
                  'subcode',sub if type(sub)==int else '-', 'reason',reason,flush=True)
            raise ValueError()
        return body


def ig_record(result):
    # Instagram can wrap a single exchange or /me result in a data array.
    if 'data' not in result:
        return result
    rows=result['data']
    if not isinstance(rows,list) or len(rows)!=1 or not isinstance(rows[0],dict):
        raise ValueError()
    return rows[0]


def instagram_authorization(settings,state):
    params=dict(client_id=settings['client_id'],redirect_uri=settings['redirect_uri'],
                scope='instagram_business_basic',response_type='code',state=state,enable_fb_login='0')
    return dict(state=state,url='https://www.instagram.com/oauth/authorize?'+urlencode(params))


def instagram_media(settings,code):
    auth=ig_record(ig_request('https://api.instagram.com/oauth/access_token',
                              fields={**settings,'grant_type':'authorization_code','code':code}))
    token=auth['access_token']
    uid=str(auth['user_id'])
    if not uid.isdigit() or not token:
        raise ValueError()
    permissions=auth.get('permissions')
    if isinstance(permissions,str):
        permissions=re.split(r'[, ]+',permissions)
    if isinstance(permissions,list) and 'instagram_business_basic' not in permissions:
        raise HTTPException(403,'ig_permission')
    # Keep the app-scoped login ID distinct from the professional media owner ID.
    credentials=dict(token=token,secret=settings['client_secret'])
    try:
        profile=ig_record(ig_request(IG_GRAPH+'/me?fields=user_id,username',**credentials))
        name=profile.get('username')
        media_owner=str(profile.get('user_id','me'))
        if not isinstance(name,str) or not name or (media_owner!='me' and not re.fullmatch('[0-9]+',media_owner)):
            raise ValueError()
    except ValueError:
        raise HTTPException(502,'ig_profile') from None
    base=IG_GRAPH+'/'+media_owner
    pilot=os.getenv('FINDZIA_INSTAGRAM_TEST_USERNAME','').strip().lstrip('@').lower()
    if pilot and name.lower()!=pilot:
        raise HTTPException(403,'ig_pilot')
    fields='id,media_type,media_url,children{media_type,media_url}'
    items={}
    for caption in (True,False):
        try:
            feed=ig_request(base+'/media?'+urlencode(dict(limit=100,fields=fields+(',caption' if caption else ''))),**credentials)
            break
        except ValueError:
            if not caption:
                raise HTTPException(502,'ig_media') from None
    if not isinstance(feed.get('data'),list):
        raise HTTPException(502,'ig_media')
    for post in feed['data'][:100]:
        images=post.get('children',{}).get('data',[]) if post.get('media_type')=='CAROUSEL_ALBUM' else [post]
        image=next((m['media_url'] for m in images if m.get('media_type')=='IMAGE' and m.get('media_url')),None)
        if not image or not str(post.get('id','')).isdigit():
            continue
        try:
            external(image)
        except ValueError:
            continue
        key=hashlib.sha256(('media:'+str(post['id'])).encode()).hexdigest()
        items[key]=dict(ig_key=key,image=image,caption=str(post.get('caption') or '')[:1500])
    return uid,dict(username=name,items=list(items.values()))


def install(app,store,account,read_body,phone_input,reply):
    slots=asyncio.Semaphore(6)
    # Keep only processed previews, scoped to a verified account, in bounded memory.
    previews=OrderedDict()
    preview_bytes=0
    preview_budget=32*1024*1024

    def remember(key,photo):
        nonlocal preview_bytes
        previous=previews.pop(key,None)
        if previous:
            preview_bytes-=len(previous[1])
        now=time.monotonic()
        while previews and (preview_bytes+len(photo)>preview_budget or next(iter(previews.values()))[0]<=now):
            preview_bytes-=len(previews.popitem(last=False)[1][1])
        if len(photo)<=preview_budget:
            previews[key]=(now+1800,photo)
            preview_bytes+=len(photo)

    def admit(owner,phone,action):
        with closing(store.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            now=int(time.time())
            if phone and not verified(db,owner,phone,now):
                raise HTTPException(403,'verify_phone')
            owner=hashlib.sha256(owner.encode()).hexdigest()
            db.execute('DELETE FROM listing_import_usage WHERE created<=?',(now-86400,))
            if action.startswith('img:'):
                # Legacy "image" rows lack a URL fingerprint. Count them only
                # against the request ceiling, never as distinct new images.
                total,distinct,seen=db.execute("""
                    SELECT count(*),count(DISTINCT CASE WHEN action!='image' THEN action END),
                           max(action=?) FROM listing_import_usage
                    WHERE owner=? AND (action='image' OR action GLOB 'img:*')
                """,(action,owner)).fetchone()
                if total>=600 or (distinct>=200 and not seen):
                    raise HTTPException(429,'bulk_image_limit')
            else:
                count=db.execute('SELECT count(*) FROM listing_import_usage WHERE owner=? AND action=?',
                                 (owner,action)).fetchone()[0]
                if count>=15:
                    raise HTTPException(429,'slow_down')
            db.execute('INSERT INTO listing_import_usage VALUES(?,?,?)',(owner,action,now))

    async def require_preview(request, data):
        # An editable seller contact number cannot confer preview access.
        # Require a separate, active SMS login even for signed-in sellers.
        owner=os.getenv('FINDZIA_INSTAGRAM_OWNER_PHONE','').strip()
        session=data.get('preview_access')
        accounts=getattr(app.state,'findzia_accounts',None)
        if (not accounts or request.headers.get('origin') not in accounts.origins
            or not re.fullmatch(r'\+[1-9][0-9]{6,14}',owner)
            or not isinstance(session,str) or not 1<=len(session)<=256):
            raise HTTPException(403,'private_preview')
        try:
            identity=await asyncio.to_thread(accounts.member,session)
        except HTTPException:
            raise HTTPException(403,'private_preview') from None
        if identity.get('provider')!='phone' or identity.get('phone')!=owner:
            raise HTTPException(403,'private_preview')

    @app.post('/api/listings/bulk/instagram-preview')
    async def preview_status(request: Request):
        accounts=getattr(app.state,'findzia_accounts',None)
        if not accounts:
            raise HTTPException(403,'private_preview')
        await require_preview(request,await accounts.body(request))
        return reply(dict(allowed=True))

    @app.post('/api/listings/bulk/instagram-login')
    async def instagram_login(request: Request):
        # Only this entry point is for guests. All listing writes still require a session.
        accounts=getattr(app.state,'findzia_accounts',None)
        site=request.headers.get('origin')
        settings=ig_settings(site)
        if not accounts or not accounts.available or not store.ready:
            raise HTTPException(503,'unavailable')
        if site not in accounts.origins:
            raise HTTPException(403,'origin')
        data=await accounts.body(request)
        await require_preview(request,data)
        action=data.get('action')
        if action=='status':
            return reply(dict(available=bool(settings)))
        if not settings:
            raise HTTPException(503,'ig_setup')
        if request.headers.get('authorization'):
            raise HTTPException(409,'already_signed_in')
        accounts.allow_request(request)
        client=settings['client_id']
        if action=='start':
            state=await asyncio.to_thread(accounts.instagram_start,site,client,data.get('challenge'))
            return reply(instagram_authorization(settings,state))
        code=data.get('code')
        if action!='finish' or not isinstance(code,str) or not 1<=len(code)<=4096:
            raise HTTPException(422,'invalid')
        await asyncio.to_thread(accounts.instagram_consume,site,client,data.get('state'),data.get('verifier'))
        async with slots:
            try:
                uid,feed=await asyncio.to_thread(instagram_media,settings,code)
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(502,'ig_connect') from None
        await asyncio.to_thread(admit,'instagram:'+client+':'+uid,'','instagram')
        session=await asyncio.to_thread(accounts.login_verified_instagram,client,uid)
        return reply(dict(**feed,session=session))

    @app.post('/api/listings/bulk/instagram')
    async def instagram(request: Request):
        member=await account(request,True)
        data=await read_body(request)
        await require_preview(request,data)
        origin=request.headers.get('origin')
        settings=ig_settings(origin)
        action=data.get('action')
        if action=='status':
            return reply(dict(available=bool(settings)))
        if not settings:
            raise HTTPException(503,'ig_setup')
        phone=phone_input(data)
        owner=member['id']
        if action=='start':
            await asyncio.to_thread(admit,owner,phone,'instagram')
            state=secrets.token_urlsafe(32)
            await asyncio.to_thread(ig_state,owner,phone,origin,state,True)
            return reply(instagram_authorization(settings,state))
        code=data.get('code')
        state=data.get('state')
        if (action!='finish' or not isinstance(code,str) or not 1<=len(code)<=4096
            or not isinstance(state,str) or not re.fullmatch('[A-Za-z0-9_-]{43}',state)):
            raise HTTPException(422,'invalid')
        await asyncio.to_thread(ig_state,owner,phone,origin,state,False)
        async with slots:
            try:
                _,result=await asyncio.to_thread(instagram_media,settings,code)
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(502,'ig_connect') from None
        return reply(result)

    def ig_state(owner,phone,origin,state,create):
        # Bind each launch to the signed-in merchant, phone and site, including across workers.
        tag='ig:'+hashlib.sha256((origin+'|'+phone+'|'+state).encode()).hexdigest()
        key=hashlib.sha256(owner.encode()).hexdigest()
        with closing(store.connect()) as db,db:
            db.execute('BEGIN IMMEDIATE')
            now=int(time.time())
            if phone and not verified(db,owner,phone,now):
                raise HTTPException(403,'verify_phone')
            if create:
                db.execute('INSERT INTO listing_import_usage VALUES(?,?,?)',(key,tag,now))
            elif db.execute('DELETE FROM listing_import_usage WHERE owner=? AND action=? AND created>?',
                            (key,tag,now-600)).rowcount!=1:
                raise HTTPException(403,'ig_expired')

    @app.post('/api/listings/bulk/import')
    async def read_import(request: Request):
        member=await account(request,True)
        data=await read_body(request)
        if data.get('rights') is not True:
            raise HTTPException(422,'consent')
        action=data.get('source')
        if action not in ('image','file'):
            raise HTTPException(422,'invalid')
        usage=action
        if action=='image':
            try:
                host,path=external(data.get('url'))
            except ValueError:
                raise HTTPException(422,'bulk_image') from None
            usage='img:'+hashlib.sha256((host+path).encode()).hexdigest()
        await asyncio.to_thread(admit,member['id'],phone_input(data),usage)
        if action=='image':
            key=(member['id'],usage)
            cached=previews.get(key)
            if cached and cached[0]>time.monotonic():
                return reply(dict(photo=cached[1]))
        if slots.locked():
            raise HTTPException(429,'bulk_busy')
        async with slots:
            try:
                if action=='image':
                    photo=await asyncio.to_thread(image_data,data['url'])
                    remember(key,photo)
                    return reply(dict(photo=photo))
                rows=await asyncio.to_thread(spreadsheet,data['file'])
                return reply(dict(items=rows))
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(422,'bulk_'+action) from None
