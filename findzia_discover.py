"""Browse current merchant offers only. No access to personal search histories."""
import asyncio
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import time

from fastapi import HTTPException
from urllib.parse import urlsplit
from experiment.findzia_market_evidence import GENERIC_CCTLDS, MerchantMarkets
from findzia_merchant_catalog import MARKETS, https_url, search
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


def storefront_matches(url, market, evidence, *, require_known):
    """Shipping from a local warehouse must not override an overseas storefront."""
    if not https_url(url):
        return False
    suffix = urlsplit(url).hostname.rstrip('.').split('.')[-1].lower()
    if len(suffix) == 2 and suffix not in GENERIC_CCTLDS:
        if ('gb' if suffix == 'uk' else suffix) != market.lower():
            return False
    code, _ = evidence.evidence({'url': url})
    return code == market.lower() if code else not require_known


def local_offers(store, path, market, currency, query, evidence):
    rows = []
    # Use the same approved public cards as All listings, never private seller fields.
    if query and getattr(store, 'ready', False):
        try:
            page = store.browse(market, query, photo_products=True)
            for ad in page['items']:
                if ad['currency'] != currency or not ad['has_photo'] or ad['kind'] != 'product':
                    continue
                key = ad['id']
                rows.append(dict(title=ad['title'], price=ad['price'], merchant='Findzia',
                                 url='https://findzia.com/listing?from=market&id='+key,
                                 image='https://api.findzia.com/api/listings/'+key+'/photo?small=true',
                                 currency=currency, scope='local', country=market))
        except sqlite3.Error:
            pass
    for row in offers(path, market, query):
        # An imported feed's target country alone is not proof of store location.
        if row.get('currency') == currency and storefront_matches(row.get('url'), market, evidence, require_known=True):
            rows.append(dict(row, scope='local', country=market))
    return rows[:24]


def install(app, store, currencies, reply, catalog):
    path=os.getenv('FINDZIA_MERCHANT_CATALOG_DB') or str(Path(store.path).parent/'findzia-merchant-catalog.sqlite3')
    slots=asyncio.Semaphore(2)
    last_call={}
    evidence = getattr(catalog, 'markets', None) or MerchantMarkets(MARKETS)

    @app.get('/api/listings/discover')
    async def discover(country:str,topic:str='',lang:str='en',filters:str='',cursor:str=''):
        market=country.upper()
        if market.lower() not in currencies or (topic and topic not in TOPICS):
            raise HTTPException(422,'market')
        currency = currencies[market.lower()]
        if cursor and (not topic or len(cursor)>2048 or not cursor.isprintable()):
            raise HTTPException(422, 'cursor')
        try:
            query = refine(topic, filters)
        except (KeyError, ValueError):
            raise HTTPException(422, 'filters')
        if cursor:
            rows, counts = [], await asyncio.to_thread(demand.read, store, market)
        else:
            rows, counts = await asyncio.gather(asyncio.to_thread(local_offers,store,path,market,currency,query,evidence),
                                                asyncio.to_thread(demand.read,store,market))
        next_page = ''
        enabled=bool(catalog and catalog.enabled())
        busy = bool(topic and enabled and len(rows)<24)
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
                            if (not item.get('in_stock') or item.get('destination_country') != market
                                    or item.get('market_scope') != 'local' or item.get('merchant_country') != market
                                    or item.get('currency') != currency
                                    or not storefront_matches(item.get('url'), market, evidence, require_known=False)):
                                continue
                            rows.append(dict(title=item['title'],merchant=item['store'],url=item['url'],
                                image=item['image'],price=item['price_amount'],currency=item['currency'],
                                scope='local',country=market))
                    except (TimeoutError,KeyError,ValueError,TypeError,OSError):
                        pass
        items,seen=[],set()
        for row in rows:
            if row.get('country') != market or row.get('scope') != 'local' or row.get('currency') != currency:
                continue
            if row['url'] in seen or not https_url(row['url']) or not https_url(row['image']):
                continue
            seen.add(row['url'])
            items.append({k:row[k] for k in ('title','price','currency','image','url','merchant','scope','country') if k in row})
        demand.rank(items, counts)
        payload = dict(items=items[:24], browse=enabled or bool(rows))
        if next_page:
            payload['cursor'] = next_page
        if busy and not items:
            payload['retry'] = True
        if not topic:
            payload['order'] = demand.order(counts)
        return reply(payload)
