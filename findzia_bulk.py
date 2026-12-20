"""One-time merchant imports. No saved store credentials or automated publication."""
import asyncio
import base64
import csv
import hashlib
import io
import ipaddress
import json
import re
import socket
import time
import zipfile
import zlib
from collections import OrderedDict
from contextlib import closing
from datetime import date, datetime, timedelta
from urllib.parse import urlsplit, urljoin, quote
from zoneinfo import ZoneInfo

import urllib3
from fastapi import HTTPException, Request
from lxml import etree
from PIL import Image, ImageOps

from findzia_listing_phone import verified
from findzia_catalog_pages import parse_page, StoreBlocked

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


def download(url, image=False, *, page=False, redirects=0, until=None):
    if until is not None and time.monotonic()>=until:
        raise ValueError()
    host,path=external(url)
    # Resolve once, connect to that exact public IP, verify the original TLS name.
    ips=[r[4][0] for r in socket.getaddrinfo(host,443,socket.AF_INET,socket.SOCK_STREAM)]
    if not ips or not all(ipaddress.ip_address(ip).is_global and not ipaddress.ip_address(ip).is_multicast for ip in ips):
        raise ValueError()
    limit=6_000_000 if image else 4_000_000
    accept='image/*' if image else 'application/json'
    if page:
        accept='text/html,application/xhtml+xml,application/json,application/xml,text/xml,application/rss+xml,application/atom+xml'
    path=quote(path,safe="/%:;?@!$&'()*+,=-._~[]")
    with urllib3.HTTPSConnectionPool(ips[0],port=443,server_hostname=host,assert_hostname=host,
                                      cert_reqs='CERT_REQUIRED') as pool:
        r=pool.urlopen('GET',path,headers={'Host':host,'Accept':accept,
                       'Accept-Encoding':'gzip' if page else 'identity','User-Agent':'Findzia-Catalog-Import/1.0'},
                       redirect=False,retries=False,preload_content=False,decode_content=False,
                       timeout=urllib3.Timeout(connect=3,read=4) if until else urllib3.Timeout(connect=4,read=6))
        try:
            mime=r.headers.get('Content-Type','').lower().split(';')[0].strip()
            if page and r.status in (401,403,429):
                raise StoreBlocked()
            if page and r.status in (301,302,303,307,308) and redirects<3 and r.headers.get('Location'):
                target=urljoin(url,r.headers['Location'])
                dest,_=external(target)
                if dest.removeprefix('www.')!=host.removeprefix('www.'):
                    raise ValueError()
                r.close()
                return download(target,page=True,redirects=redirects+1,until=until)
            allowed=mime.startswith('image/') if image else mime=='application/json' or mime.endswith('+json')
            if page:
                allowed=allowed or mime in ('text/html','application/xhtml+xml','text/xml','application/xml',
                                             'application/atom+xml','application/rss+xml')
            encoding=r.headers.get('Content-Encoding','identity').lower()
            if r.status!=200 or not allowed or (encoding!='identity' and not (page and encoding=='gzip')):
                raise ValueError()
            if int(r.headers.get('Content-Length','0'))>limit:
                raise ValueError()
            body=bytearray()
            deadline=min(time.monotonic()+10,until or float('inf'))
            for piece in r.stream(65536,decode_content=False):
                body.extend(piece)
                if len(body)>limit or time.monotonic()>deadline:
                    raise ValueError()
            if encoding=='gzip':
                unpack=zlib.decompressobj(16+zlib.MAX_WBITS)
                try:
                    body=unpack.decompress(body,limit+1)
                except zlib.error:
                    raise ValueError() from None
                if len(body)>limit or not unpack.eof:
                    raise ValueError()
            return (bytes(body),url) if page else bytes(body)
        finally:
            r.close()


def image_data(url):
    with Image.open(io.BytesIO(download(url,True))) as im:
        if im.format not in ('JPEG','WEBP','PNG','HEIC','HEIF') or im.width*im.height>20_000_000:
            raise ValueError()
        im=ImageOps.exif_transpose(im)
        im.thumbnail((1100,1100))
        out=io.BytesIO()
        im.convert('RGB').save(out,format='JPEG',quality=78)
        return base64.b64encode(out.getvalue()).decode('ascii')


def platform_catalog(host,path,until):
    # Prefer the complete structured feed for supported store home pages.
    routes=['/products.json?limit=100','/wp-json/wc/store/v1/products?per_page=100']
    if path.startswith('/wp-json/'):
        routes.reverse()
    for route in routes:
        try:
            payload=json.loads(download('https://'+host+route,until=until))
            woo=isinstance(payload,list)
            products=payload if woo else payload['products']
            rows=[]
            for item in products[:100]:
                if not isinstance(item,dict):
                    continue
                pictures=item.get('images') or []
                image=''
                for picture in pictures:
                    src=picture.get('src') if isinstance(picture,dict) else None
                    if not isinstance(src,str):
                        continue
                    src=src.strip()
                    if src.startswith('//'):
                        src='https:'+src
                    elif src.startswith('/'):
                        src='https://'+host+src
                    try:
                        external(src)
                    except (ValueError,UnicodeError):
                        continue
                    image=src
                    break
                if woo:
                    prices=item.get('prices') or {}
                    units=int(prices.get('currency_minor_unit',2))
                    price=str(int(prices['price'])/10**units) if 0<=units<=3 and str(prices.get('price')).isdigit() else ''
                    if prices.get('price_range'):
                        price=''
                    currency=prices.get('currency_code','')
                else:
                    options={str(v['price']) for v in item.get('variants',[]) if v.get('price')}
                    price=options.pop() if len(options)==1 else ''
                    currency=''
                rows.append(dict(title=str(item.get('name' if woo else 'title',''))[:90],
                                 image=image[:2048],price=price,currency=currency,description=''))
            if rows:
                return rows
        except (urllib3.exceptions.HTTPError, OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError):
            continue
    raise ValueError()


def storefront(url):
    try:
        host,path=external(url)
    except ValueError:
        raise HTTPException(422,'bulk_url') from None
    until=time.monotonic()+26
    if path.split('?')[0] in ('/','/products.json','/wp-json/wc/store/v1/products'):
        try:
            return platform_catalog(host,path,min(until,time.monotonic()+8))
        except ValueError:
            pass
    # Bound the work even if a shop has infinite pagination or many categories.
    queue=[url.split('#')[0]]
    visited=set()
    products={}
    size=0
    while queue and len(visited)<12 and len(products)<100 and time.monotonic()<until and size<10_000_000:
        target=queue.pop(0)
        if target in visited:
            continue
        visited.add(target)
        try:
            document,final=download(target,page=True,until=until)
            size+=len(document)
            visited.add(final)
            rows,more,links=parse_page(document,final,external)
        except StoreBlocked:
            if target==url.split('#')[0]:
                raise HTTPException(422,'bulk_blocked') from None
            continue
        except (urllib3.exceptions.HTTPError,OSError,ValueError,etree.LxmlError,RecursionError):
            if target==url.split('#')[0]:
                raise HTTPException(422,'bulk_store') from None
            continue
        for item in rows:
            key=(item['title'].casefold(),item['image'])
            if key not in products or (item['price'] and not products[key]['price']):
                products[key]=item
            if len(products)>=100:
                break
        if not any(row['image'] for row in rows):
            more=more+links
        for link in more:
            if link not in visited and link not in queue and len(queue)<100:
                queue.append(link)
    if not products:
        raise HTTPException(422,'bulk_empty')
    return list(products.values())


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
            if not verified(db,owner,phone,now):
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

    @app.post('/api/listings/bulk/import')
    async def read_catalog(request: Request):
        member=await account(request,True)
        data=await read_body(request)
        if data.get('rights') is not True:
            raise HTTPException(422,'consent')
        action=data.get('source')
        if action not in ('image','file','store'):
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
                rows=await asyncio.to_thread(spreadsheet,data['file']) if action=='file' else await asyncio.to_thread(storefront,data['url'])
                return reply(dict(items=rows))
            except HTTPException:
                raise
            except Exception:
                raise HTTPException(422,'bulk_'+action) from None
