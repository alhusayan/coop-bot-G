"""Owner procurement workspace for price lab. No queries, photos or shopper identifiers."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from decimal import Decimal, InvalidOperation
import hashlib
import json
import re
import secrets
import sqlite3
import time
from urllib.parse import urlsplit, urlunsplit
from fastapi import HTTPException, Request

DAY=86400
POOL=ThreadPoolExecutor(max_workers=2,thread_name_prefix='supplier')
GULF={'ae':'الإمارات','sa':'السعودية','qa':'قطر','bh':'البحرين','om':'عمان'}
CURRENCY=dict(AED='ae',SAR='sa',QAR='qa',BHD='bh',OMR='om')


def region(row):
    host=(urlsplit(row['url']).hostname or '').lower()
    code=host.split('.')[-1]
    if code in GULF:
        return code
    if host in ('ae.ecovacs.com','drycleanuae.com','dubailist.com','www.dubailist.com'):
        return 'ae'
    code=str(row.get('market_country') or row.get('country') or '').lower()
    return code if code in GULF else CURRENCY.get(row.get('currency'),'')


@contextmanager
def database(path):
    with closing(sqlite3.connect(path,timeout=1.5)) as db:
        db.row_factory=sqlite3.Row
        with db:
            yield db


def setup(path):
    with database(path) as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, name TEXT, seen INTEGER,
          offers TEXT, checked INTEGER DEFAULT 0, suppliers TEXT DEFAULT '[]',
          quote TEXT, revision INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS counts(id TEXT, day INTEGER, n INTEGER, PRIMARY KEY(id,day));
        CREATE TABLE IF NOT EXISTS selections(ticket TEXT PRIMARY KEY, batch TEXT, expires INTEGER, data TEXT);
        CREATE TABLE IF NOT EXISTS estimates(id TEXT PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS budget(day INTEGER PRIMARY KEY, n INTEGER);
        """)


def link(url):
    u=urlsplit(url)
    if u.scheme!='https' or not u.hostname or u.username or u.password or len(url)>1200 or '\\' in url:
        return ''
    # Keep only product variant ids; never persist tracking or user-specific parameters.
    query='&'.join(k for k in u.query.split('&') if re.fullmatch(r'variant=\d+',k))
    return urlunsplit(('https',u.hostname,u.path,query,''))


def snapshot(group):
    if group.get('status')!='ready' or group.get('condition') or group.get('market_only'):
        return
    rows=group.get('offers',[])+group.get('catalog_offers',[])+group.get('international_offers',[])
    quotes={}
    title=''
    for o in sorted(rows,key=lambda x:x.get('item_kwd') or float('inf')):
        if o.get('listing') or not o.get('item_kwd') or not link(o['url']):
            continue
        zone=o.get('region') or ('other' if o.get('international') else 'kw')
        if zone=='kw' and (o.get('catalog') or o.get('currency')!='KWD'):
            continue
        if zone not in (*GULF,'kw') or zone in quotes:
            continue
        # Only public retail titles, no query, generated labels, or marketplace ads.
        label=' '.join(str(o.get('title') or '').split())[:170]
        if not label or re.search(r'@|https?:|(?:\d[ -]?){8,}',label,re.I):
            continue
        if not title or zone=='kw':
            title=label
        quotes[zone]=dict(fils=round(o['item_kwd']*1000),url=link(o['url']),
                store=str(o.get('store') or '')[:80],catalog=bool(o.get('catalog')),
                knet=o.get('payment_method')=='KNET')
        delivery=o.get('delivery') or {}
        fee=delivery.get('fee_kwd')
        kind=delivery.get('kind')
        if (zone!='kw' and kind in ('confirmed','forward') and type(fee) in (int,float)
                and 0<=fee<=1000000):
            quotes[zone].update(shipping=round(fee*1000),shipping_kind=kind)
        if kind in ('oversize','local_large'):
            quotes[zone]['large']=True
    if not quotes:
        return
    # A changed model, size or edition must not silently inherit an old supplier quote.
    identity=' '.join(re.findall(r'\w+',title.casefold()))+'|'+str(group.get('storage') or '')
    return dict(id=hashlib.sha256(identity.encode()).hexdigest(),name=title,offers=quotes)


def track(path,services,result,*,owner=False):
    if not path:
        return
    groups=result.get('options') if result.get('status')=='options' else [result]
    if not groups:
        return
    if len(groups)==1 and not groups[0].get('condition'):
        item=snapshot(groups[0])
        if item:
            return record(path,services,item,owner=owner)
        return
    # A short-lived one-use ticket binds the selected option to server evidence.
    now=int(time.time())
    batch=secrets.token_hex(16)
    with database(path) as db:
        db.execute('DELETE FROM selections WHERE expires<?',(now,))
        for group in groups[:60]:
            item=snapshot(group)
            if item:
                key=secrets.token_hex(24)
                db.execute('INSERT INTO selections VALUES(?,?,?,?)',(('owner:' if owner else '')+key,batch,now+900,json.dumps(item)))
                group['selection_ticket']=key


def select(path,services,ticket,*,owner=False):
    if not path or not isinstance(ticket,str) or not re.fullmatch('[a-f0-9]{48}',ticket):
        return
    with database(path) as db:
        db.execute('BEGIN IMMEDIATE')
        hit=db.execute('SELECT * FROM selections WHERE ticket=? AND expires>=?',(('owner:' if owner else '')+ticket,int(time.time()))).fetchone()
        if not hit:
            return
        db.execute('DELETE FROM selections WHERE batch=?',(hit['batch'],))
    return record(path,services,json.loads(hit['data']),owner=owner)


def record(path,services,item,*,owner=False):
    now=int(time.time())
    day=(now+10800)//DAY
    key=item['id']
    lookup=False
    with database(path) as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('DELETE FROM counts WHERE day<?',(day-29,))
        db.execute('DELETE FROM budget WHERE day<?',(day,))
        db.execute('DELETE FROM selections WHERE expires<?',(now,))
        db.execute('''DELETE FROM products WHERE seen<? AND quote IS NULL
                      AND id NOT IN (SELECT id FROM estimates)''',(now-30*DAY,))
        db.execute("""INSERT INTO products(id,name,seen,offers) VALUES(?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET seen=excluded.seen,offers=excluded.offers""",
            (key,item['name'],now,json.dumps(item['offers'])))
        if not owner:
            db.execute('INSERT INTO counts VALUES(?,?,1) ON CONFLICT(id,day) DO UPDATE SET n=n+1',(key,day))
        if services.get('SERPER_API_KEY') and services.get('_serper_json'):
            db.execute('INSERT OR IGNORE INTO budget VALUES(?,0)',(day,))
            if db.execute('SELECT n FROM budget WHERE day=?',(day,)).fetchone()[0]<30:
                lookup=db.execute("""UPDATE products SET checked=? WHERE id=? AND
                        (checked<? OR (instr(suppliers,'"minimum"')=0 AND checked<?))""",
                        (now,key,now-DAY,now-120)).rowcount
                if lookup:
                    db.execute('UPDATE budget SET n=n+1 WHERE day=?',(day,))
    print('LAB BUSINESS recorded',','.join(item['offers']),bool(lookup),flush=True)
    if lookup:
        job=POOL.submit(discover,path,services,item,now)
        if owner and job:
            # Owner searches return the leads in the same view when ready.
            from concurrent.futures import TimeoutError
            try:
                job.result(timeout=20)
            except TimeoutError:
                return dict(focus=key,pending=True)
    return dict(focus=key)


def advertised(row,currency):
    """Return a single public item price, never a trusted supplier cost."""
    raw=str(row.get('price') or '')
    if str(row.get('currency') or row.get('priceCurrency') or '').upper()==currency:
        raw=currency+' '+raw
    data=raw+' '+str(row.get('snippet') or '')[:600]
    if re.search(r'(?i)monthly|installment|per month|deposit|out of stock|sold out|starting|shipping fee|down payment|/mo\b|شهري|دفعة',data):
        return ''
    amounts=re.findall(r'(?i)\b'+currency+r'\s*([0-9][0-9,]*(?:\.\d{1,3})?)(?![\w,]|\.\d)',data)
    values={x.replace(',','') for x in amounts if re.fullmatch(r'(?:[0-9]{1,6}|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.\d{1,3})?',x)}
    return currency+' '+next(iter(values)) if len(values)==1 and Decimal(next(iter(values)))>0 else ''


def discover(path,services,item,now):
    """B2B directory leads only. A search excerpt can never set a cost or approve a seller."""
    try:
        import findzia_price_native as native
        from findzia_price_lab import model_words
        name=item['name']
        key=native.keyword(name)
        tokens=[w for w in model_words(name).split() if len(w)>1][:9]
        if not tokens:
            return
        phrase=' '.join(tokens[:6])
        if key and key not in phrase:
            phrase+=' '+key
        # Avoid forcing every technical spec from the retail title into the supplier query.
        from findzia_price_lab import has_model
        compact=' '.join(tokens[:4])
        if key and key not in compact and key in model_words(name)[:60]:
            compact+=' '+key
        models=[w for w in compact.split() if re.search('[0-9]',w) and re.search('[a-z]',w)]
        leads={}
        for query in (compact+' wholesale Dubai',compact+' distributor B2B GCC'):
            data=services['_serper_json']('search',dict(q=query,gl='ae',hl='en',num=10),5,purpose='listing_price') or {}
            for row in (data.get('organic') or [])[:10]:
                url=link(row.get('link') or '')
                if not url:
                    continue
                host=urlsplit(url).hostname
                if not re.fullmatch(r'[a-z0-9.-]+\.[a-z]{2,12}',host) or host in leads:
                    continue
                title=str(row.get('title') or '')[:145]
                info=(title+' '+str(row.get('snippet') or ''))[:660]
                if not re.search(r'(?i)\b(?:wholesale(?:rs?)?|distributors?|dealers?|b2b|trade prices?|bulk|resellers?)\b|جملة|موزع',info):
                    continue
                normalized=model_words(info)
                if not all(has_model(code,normalized) for code in models):
                    continue
                if len(set(tokens)&set(normalized.split()))<min(3,len(set(tokens))):
                    continue
                if re.search(r'(?i)\b(?:accessories|replacement|protector|spare parts|refurbished|replica)\b',title):
                    continue
                minimum=re.search(r'(?i)\b(?:moq|minimum order(?: quantity)?)\s*[:=-]?\s*(\d{1,5})\s*(?:units?|pcs|pieces?)\b',info)
                leads[host]=dict(url=url,host=host,title=title,minimum=minimum[1] if minimum else '')
            if leads:
                break
        # Fill coverage gaps with clearly labeled search leads, not ranked offers.
        from findzia_price_hybrid import same_variant
        from findzia_price_lab import wholesale
        from findzia_price_local import non_listing
        found=list(leads.values())[:5]
        for zone,currency in [('ae','AED'),('sa','SAR')]:
            if zone in item['offers']:
                continue
            result=services['_serper_json']('search',dict(q=phrase+' '+currency,gl=zone,hl='en',num=8),4,purpose='listing_price') or {}
            candidates=[]
            for hit in (result.get('organic') or [])[:8]:
                url=link(hit.get('link') or '')
                title=str(hit.get('title') or '')[:180]
                row=dict(raw_title=title,url=url)
                if not url or non_listing(url) or wholesale(row) or not same_variant(phrase,row):
                    continue
                amount=advertised(hit,currency)
                if amount:
                    candidates.append(dict(url=url,host=urlsplit(url).hostname,title=title,
                                           market=GULF[zone],amount=amount))
            if candidates:
                found.append(min(candidates,key=lambda x:Decimal(x['amount'].split()[1])))
        with database(path) as db:
            db.execute('UPDATE products SET suppliers=? WHERE id=? AND checked=?',
                    (json.dumps(found),item['id'],now))
        print('LAB BUSINESS supplier leads',len(leads),flush=True)
    except Exception as error:
        print('LAB BUSINESS discovery',type(error).__name__,flush=True)


def validate(data):
    # Store integer fils. Missing fees are unknown, never silently zero.
    fields={}
    for k in ('unit','freight','fees','reserve'):
        s=str(data.get(k,''))
        if not re.fullmatch(r'\d{1,7}(?:\.\d{1,3})?',s):
            raise ValueError(k)
        fields[k]=int(Decimal(s)*1000)
    if not fields['unit']:
        raise ValueError('unit')
    for k in ('qty','moq'):
        if not re.fullmatch('[1-9][0-9]{0,4}',str(data.get(k,''))):
            raise ValueError(k)
        fields[k]=int(data[k])
    for k in ('supplier','warranty'):
        s=data.get(k)
        if not isinstance(s,str) or len(s)>100 or not s.strip():
            raise ValueError(k)
        fields[k]=s.strip()
    for k in ('trusted','stock','written'):
        fields[k]=data.get(k) is True
    fields['saved']=int(time.time())
    return fields


def calculate(kw,q,now):
    if not kw:
        return {}
    price=kw['fils']
    sell=price-min(2000,price//10)
    result=dict(sell=sell)
    if q:
        delivered=q['unit']+(q['freight']+q['qty']-1)//q['qty']
        cost=delivered+q['fees']+q['reserve']
        profit=sell-cost
        result.update(landed=delivered,cost=cost,profit=profit,total=(sell-q['unit']-q['fees']-q['reserve'])*q['qty']-q['freight'],
              viable=profit>0 and q['qty']>=q['moq'] and q['trusted'] and q['stock'] and q['written']
                    and now-q['saved']<=DAY)
    return result


def planning_costs(name,offers):
    """Editable planning assumptions for one unit. No supplier or customs verification."""
    import findzia_price_lab as lab
    parcel=lab._parcel_estimate([],name)
    large=parcel[0] or any(x.get('large') for x in offers.values())
    for zone,o in offers.items():
        if zone=='kw':
            o.update(shipping=0,shipping_kind='pickup')
        elif 'shipping' not in o:
            # Support history captured before delivery was retained.
            delivery=lab._delivery(dict(country=zone,url=o['url']),
                    dict(item_kwd=o['fils']/1000,shipping_kwd=None),parcel,{})
            if delivery['kind']=='forward' and not large:
                o.update(shipping=round(delivery['fee_kwd']*1000),shipping_kind='forward')
            else:
                # Planning budgets, not carrier quotes.
                bulky=large or re.search(r'(?i)deebot|robot vacuum|مكنسة روبوت',name)
                o.update(shipping=50000 if bulky else 10000,shipping_kind='budget')
    return dict(delivery=3500 if large else 1500,payment_pct=2,warranty_pct=1,import_pct=5)


def validate_edits(data):
    if not isinstance(data,dict):
        raise ValueError()
    for k,n in data.items():
        if k=='source':
            if not isinstance(n,str) or n not in ('kw','quote',*GULF):
                raise ValueError()
        elif k in ('unit','qty','sell','freight','importFee','payment','delivery','reserve'):
            minimum=1 if k in ('unit','sell','qty') else 0
            if type(n) is not int or not minimum<=n<=(99999 if k=='qty' else 999999999):
                raise ValueError()
        else:
            raise ValueError()
    return data


def report(path,focus=''):
    now=int(time.time())
    day=(now+10800)//DAY
    with database(path) as db:
        rows=db.execute("""SELECT p.*,e.data AS edits,coalesce(sum(c.n),0) AS demand FROM products p LEFT JOIN estimates e ON e.id=p.id
            LEFT JOIN counts c ON p.id=c.id AND c.day>=? GROUP BY p.id
            ORDER BY p.id=? DESC,seen DESC,demand DESC LIMIT 600""",(day-29,focus)).fetchall()
    result=[]
    for row in rows:
        d=dict(row)
        for k in ('offers','quote','suppliers'):
            d[k]=json.loads(d[k]) if d[k] else None
        d['edits']=json.loads(d['edits']) if d['edits'] else {}
        d['planning']=planning_costs(d['name'],d['offers'])
        d['age']=now-d['seen']
        d['calc']=calculate(d['offers'].get('kw'),d['quote'],now)
        if d['age']>14400:
            d['calc']['viable']=False
        result.append(d)
    return dict(items=result)


def save(path,body):
    key=body.get('id')
    if not isinstance(key,str) or not re.fullmatch('[a-f0-9]{64}',key) or type(body.get('revision')) is not int:
        raise ValueError()
    if body.get('action')=='estimate':
        if type(body.get('seen')) is not int:
            raise ValueError()
        edits=validate_edits(body.get('edits'))
        with database(path) as db:
            if not db.execute('UPDATE products SET revision=revision+1 WHERE id=? AND revision=? AND seen=?',
                    (key,body['revision'],body.get('seen'))).rowcount:
                raise HTTPException(409,'refresh')
            if edits:
                db.execute('INSERT OR REPLACE INTO estimates VALUES(?,?)',(key,json.dumps(edits)))
            else:
                db.execute('DELETE FROM estimates WHERE id=?',(key,))
        return
    quote=None if body.get('clear') is True else json.dumps(validate(body))
    with database(path) as db:
        if not db.execute('UPDATE products SET quote=?,revision=revision+1 WHERE id=? AND revision=?',
                          (quote,key,body['revision'])).rowcount:
            raise HTTPException(409,'refresh')
        db.execute('DELETE FROM estimates WHERE id=?',(key,))


async def search_tokens(engine,request,query):
    """Read the same authoritative Kuwait text results as the price page."""
    from findzia_price_lab import wholesale
    services=engine.s
    payload=dict(query=query,country='kw',lang='ar',force_specific=True)
    response=await services['web_api_search_stream'](services['_RefineRequest'](request,payload))
    if response.status_code>=400:
        raise HTTPException(response.status_code,'search_unavailable')
    rows={}
    def update(row):
        if not isinstance(row,dict) or not row.get('url'):
            return
        url=row['url']
        merged={**rows.get(url,{}),**row}
        if wholesale(merged):
            rows.pop(url,None)
        else:
            rows[url]=merged
    buf=b''
    stream=response.body_iterator
    try:
        async for chunk in stream:
            buf+=chunk.encode() if isinstance(chunk,str) else chunk
            lines=buf.split(b'\n')
            buf=lines.pop()
            for line in lines:
                if not line.strip():
                    continue
                event=json.loads(line)
                kind=event.get('event')
                if kind=='error' and not event.get('recoverable'):
                    raise HTTPException(503,'search_unavailable')
                if kind=='remove':
                    rows.pop(event.get('url'),None)
                if kind in ('upsert','result'):
                    update(event.get('item'))
                if kind in ('snapshot','done'):
                    for k in ('all_results','results','items'):
                        if isinstance(event.get(k),list) and event[k]:
                            if event.get('authoritative'):
                                rows.clear()
                            for row in event[k]:
                                update(row)
                            break
                if kind=='done':
                    return [r['evaluation_token'] for r in sorted(rows.values(),key=lambda r:not r.get('price'))
                            if r.get('evaluation_token') and not r.get('hidden') and r.get('in_stock') is not False][:256]
        raise HTTPException(503,'incomplete_stream')
    finally:
        if hasattr(stream,'aclose'):
            await stream.aclose()


async def owner_scan(path,engine,request,body):
    import findzia_price_lab as lab
    if not engine or not engine.s.get('WEB_API_ENABLED'):
        raise HTTPException(503,'search_unavailable')
    if body['action']=='choose':
        out=await asyncio.to_thread(select,path,engine.s,body.get('ticket'),owner=True)
        if not out:
            raise HTTPException(409,'expired')
        return out
    query=body.get('query')
    if not isinstance(query,str) or not 2<=len(query.strip())<=220:
        raise HTTPException(422,'query')
    query=query.strip()
    rid='business:'+secrets.token_hex(16)
    lab.start_lab_search(rid)
    try:
        tokens=await asyncio.wait_for(search_tokens(engine,request,query),175)
        def compare():
            if not lab.SLOTS.acquire(False):
                raise HTTPException(429,'busy')
            try:
                return lab.ranked(engine,dict(query=query,offer_tokens=tokens))
            finally:
                lab.SLOTS.release()
        result=await asyncio.wait_for(asyncio.to_thread(compare),60)
        out=await asyncio.to_thread(track,path,engine.s,result,owner=True)
        if out:
            return out
        choices=[dict(label=g.get('model') or g['offers'][0]['title'],storage=g.get('storage',''),
                      ticket=g['selection_ticket']) for g in result.get('options',[]) if g.get('selection_ticket')]
        return dict(choices=choices)
    finally:
        lab.end_lab_search(rid)


def install(app,path,origins,identify,reply):
    @app.on_event('startup')
    async def init_business():
        try:
            await asyncio.to_thread(setup,path)
            app.state.business_path=path
            print('LAB BUSINESS ready',flush=True)
        except (OSError,sqlite3.Error):
            print('LAB BUSINESS storage unavailable',flush=True)

    @app.post('/api/insights/business')
    async def workspace(request:Request):
        if request.headers.get('origin') not in origins or not await identify(request):
            raise HTTPException(403,'forbidden')
        if not getattr(app.state,'business_path',None):
            raise HTTPException(503,'storage')
        try:
            raw=await request.body()
            if raw:
                if len(raw)>4096:
                    raise ValueError()
                body=json.loads(raw)
                if not isinstance(body,dict):
                    raise ValueError()
                if body.get('action') in ('search','choose'):
                    try:
                        out=await owner_scan(path,getattr(app.state,'business_engine',None),request,body)
                    except HTTPException:
                        raise
                    except Exception as exc:
                        print('LAB BUSINESS owner scan',type(exc).__name__,flush=True)
                        raise HTTPException(503,'search_unavailable') from None
                    if out.get('focus'):
                        out.update(await asyncio.to_thread(report,path,out['focus']))
                    return reply(out)
                await asyncio.to_thread(save,path,body)
            return reply(await asyncio.to_thread(report,path,body['id'] if raw else ''))
        except (ValueError,InvalidOperation):
            raise HTTPException(422,'invalid_quote')
        except sqlite3.Error:
            raise HTTPException(503,'storage')
