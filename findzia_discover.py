"""Browse current merchant offers only. No access to personal search histories."""
import asyncio
from collections import OrderedDict, deque
from contextlib import closing
from datetime import date, datetime, timezone
import json
import math
import os
from pathlib import Path
import sqlite3
import time
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException, Request
from experiment.findzia_market_evidence import MerchantMarkets
from findzia_merchant_catalog import MARKETS, https_url, search
from findzia_discover_rank import Demand
import findzia_store_review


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

# Additional storefronts for the Marketplace display only. Verified 2026-12-20:
# atlbrick.com/pages/contact-us, barnesandnoble.com/terms/about-barnesandnoble,
# empire.co.tz/collections/building-blocks. Match exact hosts, never merchant text.
STOREFRONTS = {'atlbrick.com': 'US', 'shop.barnesandnoble.com': 'US',
               'barnesandnoble.com': 'US', 'empire.co.tz': 'TZ'}


def display_scope(row, market):
    if row.get('scope') in ('local', 'global'):
        return row['scope']
    host = urlsplit(row['url']).hostname.lower().removeprefix('www.')
    country = STOREFRONTS.get(host)
    if not country:
        return 'unknown'
    return 'local' if country == market else 'global'


class DisplayRates:
    """Public USD cross rates only. No shopper, product or price data leaves Findzia."""
    sources = (
        'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
        'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json',
    )

    def __init__(self):
        self.lock = asyncio.Lock()
        self.refresh = 0
        self.as_of = date.min
        self.rates = {}

    @staticmethod
    def fresh(day):
        return 0 <= (datetime.now(timezone.utc).date() - day).days <= 4

    async def read(self):
        async with self.lock:
            if time.monotonic() >= self.refresh:
                self.refresh = time.monotonic() + 300
                async with httpx.AsyncClient(timeout=2) as client:
                    for url in self.sources:
                        try:
                            async with asyncio.timeout(2.5):
                                response = await client.get(url)
                                response.raise_for_status()
                                data = response.json()
                            day = date.fromisoformat(data['date'])
                            rates = {key.upper(): val for key, val in data['usd'].items()
                                     if len(key) == 3 and key.isascii() and key.isalpha()
                                     and type(val) in (int, float) and math.isfinite(val) and val > 0}
                            if not self.fresh(day) or day < self.as_of or rates.get('USD') != 1:
                                continue
                            self.as_of, self.rates = day, rates
                            self.refresh = time.monotonic() + 6 * 3600
                            break
                        except (httpx.HTTPError, TimeoutError, ValueError, TypeError, KeyError, AttributeError, OverflowError):
                            continue
        if not self.fresh(self.as_of):
            return {'rates': {}}
        return {'rates': self.rates, 'date': self.as_of.isoformat()}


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
    recent = OrderedDict()

    def admit(request):
        # Keep only per-client request times, never shopper text or catalog data.
        key = hash(request.client.host if request.client else '')
        now = time.monotonic()
        hits = recent.pop(key, deque())
        recent[key] = hits
        if len(recent) > 2048:
            recent.popitem(last=False)
        while hits and now - hits[0] >= 60:
            hits.popleft()
        if len(hits) >= 40:
            raise HTTPException(429, 'busy')
        hits.append(now)
    evidence = getattr(catalog, 'markets', None) or MerchantMarkets(MARKETS)
    display_rates = DisplayRates()
    screen = findzia_store_review.install(app, store, reply)

    @app.get('/api/listings/discover/rates')
    async def rates():
        return reply(await display_rates.read())

    @app.get('/api/listings/discover')
    async def discover(request:Request,country:str,topic:str='',lang:str='en',filters:str='',cursor:str='',q:str=''):
        market=country.upper()
        if market.lower() not in currencies or (topic and topic not in TOPICS):
            raise HTTPException(422,'market')
        if len(q) > 100 or (q and not q.isprintable()):
            raise HTTPException(422, 'q')
        q = ' '.join(q.split())
        if cursor and (not (topic or q) or len(cursor)>2048 or not cursor.isprintable()):
            raise HTTPException(422, 'cursor')
        try:
            query = refine(topic, filters)
        except (KeyError, ValueError):
            raise HTTPException(422, 'filters')
        if q:
            # A typed model or brand refines the current path, even on subsequent pages.
            known = set(query.casefold().split())
            query = ' '.join([query] + [w for w in q.split() if w.casefold() not in known]).strip()
        if query:
            admit(request)
        if cursor:
            rows, counts = [], await asyncio.to_thread(demand.read, store, market)
        else:
            rows, counts = await asyncio.gather(asyncio.to_thread(offers,path,market,query),
                                                asyncio.to_thread(demand.read,store,market))
            for row in rows:
                # A feed's destination and its price currency do not prove the seller's country.
                row['scope'] = evidence.classify(row, market)['market_scope']
        next_page = ''
        busy = bool(cursor)
        enabled=bool(catalog and catalog.enabled())
        # Marketplace shares its merchant provider for both categories and submitted text.
        # Never write live provider responses to disk or charge the search wallet.
        if query and enabled and len(rows)<24:
            busy = True
            if not slots.locked():
                async with slots:
                    try:
                        result=await asyncio.wait_for(catalog.discover(query,market,
                            lang if lang in ('en','ar','fr','de','es','it','pt','tr','ru','zh','ja','ko','hi','ur','id','ms','nl') else 'en',
                            **({'cursor': cursor} if cursor else {})),9)
                        busy = result.get('status', 'ok') not in ('ok', 'empty')
                        next_page = result.get('cursor', '')
                        for item in result['items'][:24]:
                            if not item.get('in_stock') or item.get('destination_country')!=market:
                                continue
                            rows.append(dict(title=item['title'],merchant=item['store'],url=item['url'],
                                image=item['image'],price=item['price_amount'],currency=item['currency'],
                                scope=item.get('market_scope', 'unknown')))
                    except (TimeoutError,KeyError,ValueError,TypeError,OSError):
                        pass
        items,seen=[],set()
        for row in rows:
            if row['url'] in seen or not https_url(row['url']) or not https_url(row['image']):
                continue
            row['scope'] = display_scope(row, market)
            seen.add(row['url'])
            items.append({k:row[k] for k in ('title','price','currency','image','url','merchant','scope') if k in row})
        demand.rank(items, counts)
        # Do not let feed offers displace results from a live page and skip them on the next cursor.
        items, checks = screen(items)
        payload = dict(items=items, browse=enabled or bool(rows), checks=checks)
        if next_page:
            payload['cursor'] = next_page
        if busy and not items:
            payload['retry'] = True
        if not query:
            payload['order'] = demand.order(counts)
        return reply(payload)
