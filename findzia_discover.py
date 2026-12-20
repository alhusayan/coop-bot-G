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
from findzia_discover_rank import Demand


def _topics(tree, prefix=''):
    for key, node in tree.items():
        path = prefix + key
        yield path, node['query']
        yield from _topics(node.get('children', {}), path + '.')


# Share the same hierarchy with the web build and allow only exact paths.
SOURCE = Path(__file__).parent / 'frontend/source'
TREE = json.loads((SOURCE / 'discover-topics.json').read_text(encoding='utf8'))
OPTIONS = json.loads((SOURCE / 'discover-options.json').read_text(encoding='utf8'))
TOPICS = dict(_topics(TREE))
demand = Demand(TREE, OPTIONS['facets'])


def refine(topic, filters):
    if not filters:
        return TOPICS.get(topic, '')
    if not topic or len(filters) > 180:
        raise ValueError
    branch = TREE
    route = []
    prefix = []
    for part in topic.split('.'):
        prefix.append(part)
        branch = branch[part].get('children', {})
        route = OPTIONS['routes'].get('.'.join(prefix), route)
    if branch:
        raise ValueError
    chosen = {}
    for pair in filters.split(','):
        field, value = pair.split(':')
        if field not in route or field in chosen:
            raise ValueError
        chosen[field] = OPTIONS['facets'][field]['values'][value]['en']
    return ' '.join([TOPICS[topic]] + [chosen[k] for k in route if k in chosen])


def offers(path, market, query):
    if query:
        return search(path, query, market, limit=24)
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
    async def discover(country:str,topic:str='',lang:str='en',filters:str='',cursor:str=''):
        market=country.upper()
        if market.lower() not in currencies or (topic and topic not in TOPICS):
            raise HTTPException(422,'market')
        if cursor and (not topic or len(cursor)>2048 or not cursor.isprintable()):
            raise HTTPException(422, 'cursor')
        try:
            query = refine(topic, filters)
        except (KeyError, ValueError):
            raise HTTPException(422, 'filters')
        if cursor:
            rows, counts = [], await asyncio.to_thread(demand.read, store, market)
        else:
            rows, counts = await asyncio.gather(asyncio.to_thread(offers,path,market,query),
                                                asyncio.to_thread(demand.read,store,market))
        next_page = ''
        busy = bool(cursor)
        enabled=bool(catalog and catalog.enabled())
        # Fixed topics only, user-initiated, existing production provider only.
        # Never write live provider responses to disk or charge the search wallet.
        if topic and enabled and not slots.locked() and len(rows)<24:
            if len(last_call) >= 2048:
                cutoff = time.monotonic() - 4
                for old in [k for k, t in last_call.items() if t < cutoff]:
                    del last_call[old]
            key=(market,query,cursor)
            if time.monotonic()-last_call.get(key,-100)>4:
                last_call[key]=time.monotonic()
                async with slots:
                    try:
                        result=await asyncio.wait_for(catalog.discover(query,market,
                            lang if lang in ('en','ar','fr','de','es','it','pt','tr','ru','zh','ja','ko','hi','ur','id','ms','nl') else 'en',
                            **({'cursor': cursor} if cursor else {})),9)
                        busy = result.get('status', 'ok') not in ('ok', 'empty')
                        next_page = result.get('cursor', '')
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
        demand.rank(items, counts)
        payload = dict(items=items[:24], browse=enabled or bool(rows))
        if next_page:
            payload['cursor'] = next_page
        if cursor and busy:
            payload['retry'] = True
        if not topic:
            payload['order'] = demand.order(counts)
        return reply(payload)
