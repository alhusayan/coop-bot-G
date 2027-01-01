"""Private Kuwait electronics index. Persist merchant facts only, never customer queries."""
from concurrent.futures import wait
from contextlib import closing
import json
import os
import re
import sqlite3
import threading
import time
from urllib.parse import urlsplit

import findzia_price_local as local
import findzia_price_hybrid as hybrid
import findzia_price_electronics as shops
import findzia_price_best as best
import findzia_price_native as native

INTERVAL=4*3600
_LOCK=threading.Lock()
_STARTED=False
_ELECTRONIC=re.compile(r'(?i)iphone|ipad|macbook|laptop|smartphone|monitor|galaxy|playstation|nintendo|'
                r'headphone|speaker|earbud|smartwatch|airpods|tablet|computer|charger|vacuum|camera|'
                r'keyboard|mouse|gaming|television|qled|oled|\btv\b|printer|refrigerator|oven|hood|'
                r'تلفزيون|شاشة|هاتف|كمبيوتر|سماعة|ايفون|آيفون|شفاط|لابتوب|غسالة|ثلاجة|كاميرا')


def path():
    root=os.getenv('RAILWAY_VOLUME_MOUNT_PATH')
    if root and os.getenv('FZ_ELECTRONICS_INDEX','1')!='0':
        return os.path.join(root,'fz_electronics.sqlite3')


def connection():
    db=sqlite3.connect(path(),timeout=.8)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS item(
            url TEXT PRIMARY KEY, merchant TEXT, title TEXT, sku TEXT, fils INTEGER,
            status TEXT, checked INTEGER, priority INTEGER DEFAULT 0);
        CREATE INDEX IF NOT EXISTS by_shop ON item(merchant,checked);
        CREATE TABLE IF NOT EXISTS schedule(name TEXT PRIMARY KEY, value INTEGER);
        """)
    return db


def allowed(url):
    return bool(url and not re.search(r'(?i)\.\.|%2e|%2f|%5c|[\\\s]',url) and local.clean_url(url)==url and '?' not in url and len(url)<=600 and
            shops.domain(url) in hybrid.HOSTS and
            (shops.direct(url) or local.DIRECT.fullmatch(url) or
             re.fullmatch(r'https://(?:www\.)?shrwaa\.com/(?:en|ar)/[\w%-]+-[\w%-]+/?',url) or
             re.fullmatch(r'/(?:ar/|en/)?(?:collections/[\w%-]+/)?products?/[\w%-]+/?',urlsplit(url).path)))


def save(rows,unavailable=(),priority=1):
    if not path():
        return
    records=[]
    now=int(time.time())
    for row in rows:
        url=row.get('url') or ''
        if not url or not allowed(url) or url in unavailable or not hybrid.confirmed(row):
            continue
        amount=row.get('knet_kwd') or row.get('price_amount')
        title=str(row.get('raw_title') or row.get('title') or '')[:300]
        if title and isinstance(amount,(float,int)) and 0<amount<1000000:
            records.append((url,shops.domain(url),title,str(row.get('card_model') or '')[:90],
                            round(amount*1000),'available',now,priority))
    if not records and not unavailable:
        return
    with closing(connection()) as db, db:
        db.executemany("""INSERT INTO item VALUES(?,?,?,?,?,?,?,?)
            ON CONFLICT(url) DO UPDATE SET title=excluded.title,sku=excluded.sku,fils=excluded.fils,
            status=excluded.status,checked=excluded.checked,priority=max(priority,excluded.priority)""",records)
        db.executemany("UPDATE item SET status='sold',fils=NULL,checked=? WHERE url=?",
                       [(now,u) for u in unavailable])


def matching(term):
    # A stored price never enters the ranking. Re-open each matched URL.
    if not path() or not term:
        return []
    from findzia_price_lab import words
    tokens=[t for t in words(term).split() if len(t)>=3]
    if not tokens:
        return []
    anchor=max(tokens,key=lambda s:(any(c.isdigit() for c in s),len(s)))
    with closing(connection()) as db:
        candidates=db.execute("""SELECT url,title,sku FROM item
            WHERE instr(lower(title||' '||sku||' '||url),?)>0
            ORDER BY priority DESC,checked DESC LIMIT 350""",(anchor,)).fetchall()
    urls={}
    for url,title,sku in candidates:
        if allowed(url) and hybrid.same_variant(term,dict(raw_title=title,card_model=sku)):
            urls.setdefault(shops.domain(url),[]).append(url)
    return [group[n] for n in range(3) for group in urls.values() if n<len(group)][:12]


def start_checks(services,query,rows,visual):
    if not services.get('_web_merchant_document') or not services.get('BeautifulSoup'):
        return []
    term=hybrid.query_for(query,rows,visual)
    if not term:
        return []
    urls=tuple(local.clean_url(r.get('url')) for r in rows if r.get('country')=='kw')
    jobs=native.start(services,term)
    try:
        known=matching(term)
    except sqlite3.Error:
        known=[]
    if hybrid.specific(term):
        jobs.append(local.schedule(('best',term.lower()),best.find,services,term,urls+tuple(known)))
    for url in urls:
        if url and allowed(url) and url not in known:
            known.append(url)
    hosts={}
    for url in known:
        host=shops.domain(url)
        if hosts.get(host,0)>=3 or (host=='eureka.com.kw' and native.keyword(term) and services.get('app')) or (best.product(url) and hybrid.specific(term)) or (host in ('wibi.com.kw','mobile2000.com') and url in urls):
            continue
        jobs.append(local.schedule(('verified',url),hybrid.verify,services,url))
        hosts[host]=hosts.get(host,0)+1
        if sum(hosts.values())>=12:
            break
    return [j for j in jobs if j]


def finish(jobs,extra,originals,unavailable,deadline):
    done,_=wait(jobs,timeout=max(0,deadline-time.monotonic()))
    pages=[]
    for job in jobs:
        if job not in done or job.cancelled() or job.exception():
            continue
        result=job.result()
        for row in (result if isinstance(result,list) else [result]):
            if row and row.get('unavailable'):
                unavailable.add(row['url'])
            elif row and hybrid.confirmed(row):
                pages.append(row)
    try:
        save(originals+extra+pages,unavailable)
    except Exception as exc:
        print('LAB INDEX save',type(exc).__name__,flush=True)
    return pages


def feed(services,host,page):
    """Read one rotating page of public product links per retailer each cycle."""
    woo=host in shops.WOO
    base='https://'+host
    url=base+('/wp-json/wc/store/v1/products?per_page=30&page=' if woo else '/products.json?limit=30&page=')+str(page)
    doc=services['_web_merchant_document'](url,purpose='api',headers={'Accept':'application/json'},
                        timeout=(2,5),max_bytes=2500000,max_redirects=0)
    if doc.get('status')!=200 or doc.get('url')!=url or doc.get('reason'):
        return [],page
    data=json.loads(doc['text'])
    items=data if woo else data.get('products')
    if not isinstance(items,list):
        return [],page
    found=[]
    for item in items[:30]:
        title=str(item.get('name' if woo else 'title') or '')[:300]
        if not _ELECTRONIC.search(title):
            continue
        link=item.get('permalink') if woo else base+'/products/'+str(item.get('handle') or '')
        if link and allowed(link) and shops.domain(link)==host.removeprefix('www.'):
            found.append((link,shops.domain(link),title))
    return found, page+1 if len(items)==30 else 1


# Public sitemap discovery is limited to one index and one product file per host.
MAP_HOSTS=('www.xcite.com','www.trikart.com','www.alfuhod.com','shrwaa.com','best.com.kw',
           'www.jarir.com','chipsorders.com','kokonano.com','www.unionelectronics.store',
           'www.gamestore.com.kw','www.wifi-games-kw.com','www.eureka.com.kw',
           'blink.com.kw','future.com.kw','astorekw.com','gait.com.kw')


def map_links(services,host,page):
    def fetch(url):
        doc=services['_web_merchant_document'](url,purpose='api',headers={'Accept':'application/xml,text/xml'},
                      timeout=(2,5),max_bytes=4000000,max_redirects=0)
        if doc.get('status')!=200 or doc.get('reason') or doc.get('url')!=url:
            return []
        return [local.clean_url(u.strip()) for u in re.findall(
            r'<loc>\s*(?:<!\[CDATA\[)?(https://[^<>\s\]]{4,650})(?:\]\]>)?\s*</loc>',doc.get('text',''))]
    links=fetch('https://'+host+'/sitemap.xml')
    merchant=host.removeprefix('www.')
    maps=[u for u in links if u and shops.domain(u)==merchant and
          re.fullmatch(r'/[\w./-]+\.xml',urlsplit(u).path) and not urlsplit(u).query and
          re.search(r'product|sitemap[-_]?\d',urlsplit(u).path,re.I)]
    if maps:
        links=fetch(maps[(page-1)%len(maps)])
    result={}
    for url in links:
        if not url or shops.domain(url)!=merchant or not allowed(url):
            continue
        slug=urlsplit(url).path.rstrip('/').removesuffix('/p').split('/')[-1].replace('-',' ')
        if _ELECTRONIC.search(slug):
            result[url]=(url,merchant,slug[:300])
    items=list(result.values())
    offset=((page-1)//max(1,len(maps))*30)%max(1,len(items))
    return items[offset:offset+30],page+1 if items or maps else page


def claim(now):
    with closing(connection()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        db.execute("INSERT OR IGNORE INTO schedule VALUES('cycle',0)")
        return db.execute("UPDATE schedule SET value=? WHERE name='cycle' AND value<=?",
                          (now+INTERVAL,now)).rowcount==1


def cycle(services,pause=time.sleep,resume=False):
    now=int(time.time())
    fresh=claim(now)
    if not fresh:
        if not resume:
            return
        # A deployment can interrupt the initial pass. Resume its unvisited
        # pages from the shared volume, without relisting or resetting the cycle.
        with closing(connection()) as db,db:
            db.execute('BEGIN IMMEDIATE')
            if not db.execute("SELECT 1 FROM item WHERE checked=0 LIMIT 1").fetchone():
                return
            release='resume:'+os.getenv('RAILWAY_DEPLOYMENT_ID','local')
            db.execute("DELETE FROM schedule WHERE name LIKE 'resume:%' AND value<?",(now-INTERVAL,))
            if not db.execute("INSERT OR IGNORE INTO schedule VALUES(?,?)",(release,now)).rowcount:
                return
        print('LAB INDEX resuming',flush=True)
    sources=discovered=checked=verified=sold=0
    print('LAB INDEX cycle started',flush=True)
    # Store links only. No prices or inventory are assumed from the seed list.
    seeds=list(best.DIRECTORY.values())+local.stores.leads('iPad Pro M5 13 inch 256GB Cellular')[0]
    seeds+=['https://shrwaa.com/en/startec-stainless-steel-built-in-hood-90cm-it0290f23d2w4',
            'https://shrwaa.com/en/panasonic-75-inch-qled-uhd-4k-google-tv-tn-75w84cgu',
            'https://kokonano.com/panasonic-75-inch-qled-uhd-4k-google-tv-tn-75w84cgu',
            'https://www.tammstore.com/ar/products/panasonic-75-inch-qled-uhd-4k-google-tv',
            'https://zayoom.com/collections/tvs-1/products/panasonic-75-inch-qled-uhd-4k-google-tv-tn-75w84cgu']
    with closing(connection()) as db,db:
        db.executemany("INSERT OR IGNORE INTO item VALUES(?,?,?,'',NULL,'new',0,1)",
                       [(url,shops.domain(url),'') for url in seeds if allowed(url)])
    for host in (shops.SHOPIFY+shops.WOO+MAP_HOSTS if fresh else ()):
        try:
            with closing(connection()) as db:
                page=(db.execute('SELECT value FROM schedule WHERE name=?',(host,)).fetchone() or (1,))[0]
            links,nxt=(map_links if host in MAP_HOSTS else feed)(services,host,page)
            with closing(connection()) as db,db:
                db.execute('INSERT OR REPLACE INTO schedule VALUES(?,?)',(host,nxt))
                db.executemany("INSERT OR IGNORE INTO item VALUES(?,?,?,'',NULL,'new',0,0)",links)
            sources+=bool(links)
            discovered+=len(links)
            print('LAB INDEX feed',host,len(links),flush=True)
        except Exception as exc:
            print('LAB INDEX feed',host,type(exc).__name__,flush=True)
        pause(1)
    with closing(connection()) as db,db:
        db.execute("""DELETE FROM item WHERE priority=0 AND url NOT IN
                    (SELECT url FROM item WHERE priority=0 ORDER BY rowid DESC LIMIT 5000)""")
        # Rotate untracked pages fairly, giving priority to products seen in searches.
        jobs=db.execute("""SELECT url FROM (
              SELECT url, row_number() OVER (PARTITION BY merchant ORDER BY priority DESC,checked ASC,rowid) AS n
              FROM item WHERE checked<=?)
              WHERE n<=40 ORDER BY n LIMIT 600""",(now-INTERVAL+300,)).fetchall()
    print('LAB INDEX queued',len(jobs),'feed stores',sources,'links',discovered,flush=True)
    active=set()
    for n,(url,) in enumerate(jobs,1):
        if not allowed(url) or time.time()-now>=INTERVAL-120:
            continue
        try:
            row=hybrid.verify(services,url)
            checked+=1
            if row and row.get('unavailable'):
                save([], {url})
                sold+=1
            elif row and hybrid.confirmed(row) and row.get('price_amount'):
                save([row],priority=0)
                verified+=1
                active.add(shops.domain(url))
            else:
                raise ValueError('unconfirmed')
        except Exception:
            with closing(connection()) as db,db:
                db.execute("UPDATE item SET checked=?,fils=NULL,status='unknown' WHERE url=? AND checked<=?",
                           (int(time.time()),url,now))
        if n in (10,25) or n%50==0:
            print('LAB INDEX progress',n,'verified',verified,'stores',sorted(active),flush=True)
        pause(2)
    with closing(connection()) as db:
        counts=db.execute("SELECT merchant,count(*) FROM item WHERE status='available' AND checked>=? GROUP BY merchant",
                          (now-INTERVAL,)).fetchall()
    print('LAB INDEX completed',checked,'verified',verified,'sold',sold,'stores',counts,flush=True)


def start_worker(services):
    global _STARTED
    if not path() or not os.getenv('RAILWAY_SERVICE_ID'):
        return
    def run():
        time.sleep(15)
        resume=True
        while True:
            try:
                if services.get('_web_merchant_document') and services.get('BeautifulSoup'):
                    cycle(services,resume=resume)
                    resume=False
            except Exception as exc:
                print('LAB INDEX paused',type(exc).__name__,flush=True)
            time.sleep(60)
    with _LOCK:
        if not _STARTED:
            threading.Thread(target=run,name='kw-electronics',daemon=True).start()
            _STARTED=True
