"""Browse current merchant offers only. No access to personal search histories."""
import asyncio
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import time

from fastapi import HTTPException
from findzia_merchant_catalog import https_url, search

def _topics(tree, prefix=''):
    for key, node in tree.items():
        path = prefix + key
        yield path, node['query']
        yield from _topics(node.get('children', {}), path + '.')


# Share the same hierarchy with the web build and allow only exact paths.
TOPICS = dict(_topics(json.loads(
    (Path(__file__).parent / 'frontend/source/discover-topics.json').read_text(encoding='utf8')
)))


def offers(path, market, topic):
    if topic:
        return search(path, TOPICS[topic], market, limit=10)
    if not Path(path).is_file():
        return []
    try:
        with closing(sqlite3.connect(Path(path).resolve().as_uri()+'?mode=ro',uri=True,timeout=1)) as db:
            db.row_factory=sqlite3.Row
            rows=db.execute("""SELECT title,merchant,price,currency,url,image FROM merchant_products
                          WHERE market=? AND expires_at>? ORDER BY expires_at LIMIT 60""",
                          (market,int(time.time()))).fetchall()
            # Round-robin the current shops to avoid showing just one seller.
            shops={}
            for row in rows:
                shops.setdefault(row['merchant'],[]).append(dict(row))
            return [batch[i] for i in range(10) for batch in shops.values() if len(batch)>i][:10]
    except (OSError,sqlite3.Error):
        return []


def install(app, store, currencies, reply, catalog):
    path=os.getenv('FINDZIA_MERCHANT_CATALOG_DB') or str(Path(store.path).parent/'findzia-merchant-catalog.sqlite3')
    slots=asyncio.Semaphore(2)
    last_call={}

    @app.get('/api/listings/discover')
    async def discover(country:str,topic:str='',lang:str='en'):
        market=country.upper()
        if market.lower() not in currencies or (topic and topic not in TOPICS):
            raise HTTPException(422,'market')
        rows=await asyncio.to_thread(offers,path,market,topic)
        enabled=bool(catalog and catalog.enabled())
        # Fixed topics only, user-initiated, existing production provider only.
        # Never write live provider responses to disk or charge the search wallet.
        if topic and enabled and not slots.locked() and len(rows)<6:
            key=(market,topic)
            if time.monotonic()-last_call.get(key,-100)>4:
                last_call[key]=time.monotonic()
                async with slots:
                    try:
                        result=await asyncio.wait_for(catalog.discover(TOPICS[topic],market,
                            lang if lang in ('en','ar','fr','de','es','it','pt','tr','ru','zh','ja','ko','hi','ur','id','ms','nl') else 'en'),9)
                        for item in result['items']:
                            if not item.get('in_stock') or item.get('destination_country')!=market:
                                continue
                            rows.append(dict(title=item['title'],merchant=item['store'],url=item['url'],
                                image=item['image'],price=item['price_amount'],currency=item['currency'],
                                scope=item['market_scope']))
                    except (TimeoutError,KeyError,ValueError,TypeError,OSError):
                        pass
        items,seen=[],set()
        for row in rows:
            if row['url'] in seen or not https_url(row['url']) or not https_url(row['image']):
                continue
            seen.add(row['url'])
            items.append({k:row[k] for k in ('title','price','currency','image','url','merchant','scope') if k in row})
        return reply(dict(items=items[:12],browse=enabled or bool(rows)))
