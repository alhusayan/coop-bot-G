"""Browse current merchant offers only. No access to personal search histories."""
import asyncio
from collections import OrderedDict, deque
from contextlib import closing
from datetime import date, datetime, timezone
import json
from itertools import zip_longest
import math
import os
import re
from pathlib import Path
import sqlite3
import time
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException, Request
from fastapi.responses import StreamingResponse
from experiment.findzia_market_evidence import MerchantMarkets
from findzia_merchant_catalog import MARKETS, PARTNER_FEEDS, PARTNER_PARAMS, https_url, search, tokens
from findzia_market_partners import AffiliateChannel, PARTNERS, MAX_PAGE, amazon_search, etsy_search, providers
from findzia_discover_rank import Demand
from findzia_market_relevance import ali_matches
from findzia_one_catalog import OneCatalog
from findzia_market_providers import (EBAY_PAGE_SIZE, EBAY_RESULT_LIMIT, EbayBrowse,
                                      EbayPage, marketplace_catalog)
from findzia_market_language import MarketLanguage, locale
import findzia_store_review
from findzia_offer_album import Albums, photos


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
    # Global is the Marketplace display bucket for all remaining offers.
    # Leave the provider's country evidence and cached source records untouched.
    return 'local' if country and country == market else 'global'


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
        return search(path, query, market, limit=24, exclude_partners=True)
    if not Path(path).is_file():
        return []
    try:
        with closing(sqlite3.connect(Path(path).resolve().as_uri()+'?mode=ro',uri=True,timeout=1)) as db:
            db.row_factory=sqlite3.Row
            rows=db.execute(f"""SELECT title,merchant,price,currency,url,image FROM merchant_products
                          WHERE market=? AND expires_at>? AND source NOT IN {PARTNER_PARAMS}
                          ORDER BY expires_at LIMIT 60""", (market,int(time.time()),*PARTNER_FEEDS)).fetchall()
            # Round-robin the current shops to avoid showing just one seller.
            shops={}
            for row in rows:
                shops.setdefault(row['merchant'],[]).append(dict(row))
            return [batch[i] for i in range(10) for batch in shops.values() if len(batch)>i][:10]
    except (OSError,sqlite3.Error):
        return []


class MarketPages:
    """Share only predefined department pages. No shopper text, photos or disk cache."""
    lifetime = 240
    capacity = 96

    def __init__(self, catalog):
        self.catalog = catalog
        self.slots = asyncio.Semaphore(2)
        self.pending = {}
        self.pages = OrderedDict()

    def put(self, key, page):
        now = time.monotonic()
        expires = now + self.lifetime
        self.pages[key] = (expires, page)
        asyncio.get_running_loop().call_later(self.lifetime, self.expire, key, expires)
        self.pages.move_to_end(key)
        while len(self.pages) > self.capacity:
            self.pages.popitem(last=False)

    def expire(self, key, expires):
        if key in self.pages and self.pages[key][0] == expires:
            self.pages.pop(key)

    def recent(self, key):
        while self.pages and next(iter(self.pages.values()))[0] <= time.monotonic():
            self.pages.popitem(last=False)
        hit = self.pages.get(key)
        return hit[1] if hit else None

    def narrowed(self, key):
        # A cached, unfiltered page can supply a subset only with explicit
        # evidence of every requested feature in the same variant title.
        if not key or not key[3]:
            return []
        market, language, topic, filters = key
        base = self.recent((market, language, topic, ''))
        if not base:
            return []
        required = set()
        for pair in filters.split(','):
            field, value = pair.split(':')
            words = tokens(OPTIONS['facets'][field]['values'][value]['en'])
            if not words:
                return []
            required.update(words)
        return [row for row in base['items'] if required <= set(tokens(row['title']))]

    async def fetch(self, query, market, language, cursor):
        try:
            await asyncio.wait_for(self.slots.acquire(), timeout=.75)
        except TimeoutError:
            return {'status': 'busy', 'items': []}
        try:
            options = {'cursor': cursor} if cursor else {}
            if not cursor and market in ('KW', 'SA') and isinstance(self.catalog, OneCatalog):
                options['local_first'] = True
            page = await asyncio.wait_for(self.catalog.discover(query, market, language, **options), 8)
            # Keep only fields used by the marketplace. Recheck store warnings
            # and apply demand ordering to fresh copies for each viewer.
            rows = []
            for item in page['items'][:30]:
                if not item.get('in_stock') or item.get('destination_country') != market:
                    continue
                rows.append(dict(title=item['title'], merchant=item['store'], url=item['url'],
                    image=item['image'], price=item['price_amount'], currency=item['currency'],
                    scope=item.get('market_scope', 'unknown'), shopify=True,
                    images=item.get('images', [])))
                if item.get('local_basis') == 'shopify_ships_from' and item.get('merchant_country') == market:
                    rows[-1]['local_basis'] = 'shopify_ships_from'
            return dict(items=rows, status=page.get('status', 'ok'), cursor=page.get('cursor', ''))
        except (TimeoutError, KeyError, ValueError, TypeError, OSError, httpx.HTTPError, AttributeError):
            return {'status': 'unavailable', 'items': []}
        finally:
            self.slots.release()

    async def get(self, query, market, language, topic, filters, typed, cursor):
        if typed or cursor or not topic:
            return await self.fetch(query, market, language, cursor)
        key = market, language, topic, ','.join(sorted(filters.split(',')))
        recent = self.recent(key)
        if recent:
            return recent
        if key in self.pending:
            return await asyncio.shield(self.pending[key])
        if len(self.pending) >= 24:
            return {'status': 'busy', 'items': self.narrowed(key)}

        async def fill():
            try:
                page = await self.fetch(query, market, language, '')
                if page['status'] == 'ok' and page['items']:
                    self.put(key, page)
                elif page['status'] not in ('ok', 'empty') and not page['items']:
                    page['items'] = self.narrowed(key)
                return page
            finally:
                self.pending.pop(key, None)

        self.pending[key] = asyncio.create_task(fill())
        return await asyncio.shield(self.pending[key])


def split_cursor(cursor):
    # Older clients already round-trip one opaque value. A bare Shopify
    # cursor continues only Shopify. An empty cursor starts both providers.
    if not cursor:
        return '', 0
    if not cursor.isprintable() or len(cursor) > 2060:
        raise HTTPException(422, 'cursor')
    shop, offset = cursor, None
    if cursor.startswith('~fz1:'):
        raw, sep, shop = cursor.removeprefix('~fz1:').partition(':')
        if not (sep and raw.isascii() and raw.isdigit() and len(raw) <= 4):
            raise HTTPException(422, 'cursor')
        offset = int(raw)
        if not 0 < offset < EBAY_RESULT_LIMIT or offset % EBAY_PAGE_SIZE:
            raise HTTPException(422, 'cursor')
    if len(shop) > 2048:
        raise HTTPException(422, 'cursor')
    return shop, offset


def join_cursor(shop, offset):
    return f'~fz1:{offset}:{shop}' if offset is not None else shop


def market_positions(cursor):
    if not cursor:
        return '', 0, [1]*len(PARTNERS)
    if not cursor.startswith('~fz2:'):
        return (*split_cursor(cursor), [0]*len(PARTNERS))
    numbers, sep, base = cursor[5:].partition(':')
    raw = numbers.split(',')
    # Pre-Etsy cursors must not introduce a new source mid-session.
    if len(raw)==4:
        raw.append('0')
    if (not sep or len(raw) != len(PARTNERS) or len(cursor)>2090 or base.startswith('~fz2:')
            or not all(s.isascii() and s.isdigit() and len(s)<=4 and int(s)<=limit
                       for s,limit in zip(raw,MAX_PAGE))):
        raise HTTPException(422,'cursor')
    # Empty inner cursor means both original providers are exhausted.
    shop, offset = split_cursor(base) if base else ('',None)
    return shop, offset, list(map(int,raw))


def market_cursor(shop, offset, positions):
    base = join_cursor(shop,offset)
    if not any(positions):
        return base
    if len(positions)==5 and not positions[-1]:
        positions = positions[:-1]  # keep the original wire format when Etsy is exhausted
    return '~fz2:' + ','.join(map(str,positions)) + ':' + base


def translatable(row):
    return row.get('source') != 'etsy' and not row.get('partner_id', '').startswith('Amazon:')


class OfferTitles:
    """Per-worker cache of public product names only. Never cache a page or a tracking URL."""
    def __init__(self, translator):
        self.translator = translator
        self.cache = OrderedDict()

    @staticmethod
    def event(data):
        return 'data: ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n\n'

    async def batch(self, names, target, positions):
        rows = [{'title': name} for name in names]
        try:
            await self.translator.titles(rows, target)
        except Exception as exc:
            # A failed translation must never invalidate a delivered store page.
            print('DISCOVER titles', type(exc).__name__, flush=True)
            return []
        updates = []
        for row in rows:
            name, text = row['title'], row.get('display_title')
            if not text or text == name:
                continue
            key = (target, name)
            self.cache[key] = (time.monotonic() + 3600, text)
            self.cache.move_to_end(key)
            if len(self.cache) > 4096:
                self.cache.popitem(last=False)
            updates.extend((index, text) for index in positions[name])
        return updates

    async def stream(self, payload, target):
        positions = {}
        now = time.monotonic()
        for index, row in enumerate(payload['items']):
            name = row.get('title')
            if not translatable(row) or not name or len(name) > 512:
                continue
            key = (target, name)
            hit = self.cache.get(key)
            if hit and hit[0] > now:
                row['display_title'] = hit[1]
                self.cache.move_to_end(key)
            else:
                self.cache.pop(key, None)
                positions.setdefault(name, []).append(index)

        # Send the final ranked page before starting any model work. Indexes
        # refer to this page only, even after the browser reorders the cards.
        yield self.event(payload)
        names = list(positions)
        tasks = [asyncio.create_task(self.batch(names[i:i+10], target, positions))
                 for i in range(0, len(names), 10)]
        try:
            for task in asyncio.as_completed(tasks):
                updates = await task
                if updates:
                    yield self.event({'titles': updates})
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)


def install(app, store, currencies, reply, catalog):
    path=os.getenv('FINDZIA_MERCHANT_CATALOG_DB') or str(Path(store.path).parent/'findzia-merchant-catalog.sqlite3')
    catalog = marketplace_catalog(catalog)
    pages = MarketPages(catalog)
    ebay = EbayBrowse(store.path)
    app.add_middleware(AffiliateChannel)
    partners = providers(path)
    recent = OrderedDict()

    translator = MarketLanguage()
    offer_titles = OfferTitles(translator)

    def admit(request, bucket="discover"):
        # Keep only per-client request times, never shopper text or catalog data.
        key = (bucket, hash(request.client.host if request.client else ''))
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

    albums = Albums()

    async def smart_offers(text, country, lang):
        """First-page supplement inside an admitted search. No loopback or second wallet call."""
        market = country.upper()
        text = ' '.join(text.split())
        if (market not in MARKETS or market.lower() not in currencies or not 2 <= len(text) <= 100
                or not text.isprintable() or re.search(r'@|://|www\.|\d{8,}', text, re.I)):
            return []
        language = lang.lower().split('-')[0]
        if not text.isascii():
            text = await translator.interpret(text, market, '')
        wanted = set(tokens(text))
        if not wanted or not text or len(text)>100 or re.search(r'@|://|www\.|\d{8,}', text, re.I):
            return []
        payload = await collect(market, text, language, '', '', '', text,
                                '', None, smart=True)
        result, seen, per_source = [], set(), {}
        for row in payload['items']:
            if row.get('price_check') or row['scope'] != 'global':
                continue
            terms = set(tokens(row['title'] + ' ' + row['merchant']))
            # Keep explicit model numbers and require most of the product description.
            if (not all(t in terms for t in wanted if any(c.isdigit() for c in t))
                    or 3 * len(wanted & terms) < 2 * len(wanted)):
                continue
            key = row['url'].split('?')[0]
            source = row['source']
            if key in seen or per_source.get(source, 0) >= 10:
                continue
            seen.add(key)
            per_source[source] = per_source.get(source, 0) + 1
            result.append(row)
        if language != 'en' and result:
            try:
                translate = [row for row in result if row.get('source') != 'etsy']
                if translate:
                    await asyncio.wait_for(translator.titles(translate, language), 2.0)
            except (TimeoutError, httpx.HTTPError, ValueError):
                pass
        return result

    store.smart_offers = smart_offers
    store.offer_signer = getattr(catalog, 'signer', None)

    @app.post('/api/listings/discover/titles')
    async def preview_titles(request: Request):
        # Only the visible product names, never a history lookup or a new search.
        admit(request, 'preview-titles')
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > 10000:
                raise HTTPException(413, 'too large')
        try:
            data = json.loads(raw)
            lang, titles = data['lang'], data['titles']
            if (lang not in ('ar', 'en') or not isinstance(titles, list) or not 1 <= len(titles) <= 6
                    or any(not isinstance(t, str) or not 1 <= len(t.strip()) <= 300
                           or len(t) > 300 or re.search(r'://|www\.|@', t, re.I) for t in titles)):
                raise ValueError()
        except (ValueError, TypeError, KeyError):
            raise HTTPException(400, 'invalid titles')
        rows = [{'title': t} for t in titles]
        await translator.titles(rows, lang)
        return reply({'titles': [row.get('display_title') for row in rows]})

    @app.get('/api/listings/discover/album')
    async def album(request: Request, key: str):
        admit(request, 'album')
        return reply({'images': await albums.get(key) if len(key) == 24 else []})

    @app.get('/api/listings/discover/rates')
    async def rates():
        return reply(await display_rates.read())

    @app.get('/api/listings/discover/intent')
    async def intent(request: Request, country: str, q: str, topic: str=''):
        if country.lower() not in currencies or (topic and topic not in TOPICS):
            raise HTTPException(422, 'market')
        q = q.replace('\u200c', ' ').replace('\u200d', '')
        if not q.strip() or len(q) > 100 or not q.isprintable():
            raise HTTPException(422, 'q')
        admit(request, 'intent')
        text = ' '.join(q.split())
        return reply({'query': await translator.interpret(text, country.upper(), TOPICS.get(topic, ''))})

    @app.get('/api/listings/discover')
    async def discover(request:Request,country:str,topic:str='',lang:str='en',filters:str='',cursor:str='',q:str='',target:str='',
                       stream_titles:bool=False):
        market=country.upper()
        if market.lower() not in currencies or (topic and topic not in TOPICS):
            raise HTTPException(422,'market')
        if len(q) > 100 or (q and not q.isprintable()):
            raise HTTPException(422, 'q')
        q = ' '.join(q.split())
        if cursor and not (topic or q):
            raise HTTPException(422, 'cursor')
        shop_cursor, ebay_offset, positions = market_positions(cursor)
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
        # Web opts in. Existing native and JSON clients keep the single-response contract.
        live = locale(target) if stream_titles and query else ''
        payload = await collect(market, query, lang, topic, filters, cursor, q, target,
                                (shop_cursor, ebay_offset, positions), defer_titles=bool(live))
        if live and payload['items']:
            return StreamingResponse(offer_titles.stream(payload, live), media_type='text/event-stream',
                                     headers={'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no'})
        return reply(payload)

    async def collect(market, query, lang, topic, filters, cursor, q, target, position, *, smart=False, defer_titles=False):
        shop_cursor, ebay_offset, positions = position or market_positions('')
        if smart:
            rows, counts = [], {}
            positions = [int(name in ('aliexpress','etsy')) for name in PARTNERS]
        elif cursor:
            rows, counts = [], await asyncio.to_thread(demand.read, store, market)
        else:
            rows, counts = await asyncio.gather(asyncio.to_thread(offers,path,market,query),
                                                asyncio.to_thread(demand.read,store,market))
            for row in rows:
                # A feed's destination and its price currency do not prove the seller's country.
                row['scope'] = evidence.classify(row, market)['market_scope']
        next_page = ''
        busy = False
        enabled=bool(catalog and catalog.enabled())
        # No paid search provider, wallet or Smart Shopping call.
        wait = 0
        use_ebay = enabled and ebay_offset is not None and ebay.auth.enabled
        use_shop = enabled and (not cursor or bool(shop_cursor))
        active = [i for i,p in enumerate(partners) if positions[i] and market in p.sites]
        groups = []
        if query and (active or use_ebay or (use_shop and len(rows) < 24)):
            language = lang if lang in ('en','ar','fr','de','es','it','pt','tr','ru','zh','ja','ko','hi','ur','id','ms','nl') else 'en'

            async def shopify_page():
                if not use_shop:
                    return {'status': 'empty', 'items': []}
                return await pages.get(query, market, language, topic, filters, q, shop_cursor)

            async def ebay_page():
                if not use_ebay:
                    return EbayPage([])
                if not smart and not cursor and market in ('KW', 'SA'):
                    return await ebay.search(query, market, ebay_offset, local_first=True)
                return await ebay.search(query, market, ebay_offset)

            # Compare English catalog terms before localization. Native clients
            # without a title translation target still need localized source titles.
            def partner_language(i):
                if (smart or target) and PARTNERS[i] == 'aliexpress' and query.isascii():
                    return 'en'
                return language

            page, ebay_result, *extra = await asyncio.gather(shopify_page(), ebay_page(),
                *(partners[i].page(query, market, partner_language(i), positions[i]) for i in active),
                return_exceptions=True)
            for result in (page, ebay_result, *extra):
                if isinstance(result, asyncio.CancelledError):
                    raise result
            if isinstance(page, Exception):
                print('MARKET Shopify', type(page).__name__, flush=True)
                page = {'status': 'unavailable', 'items': []}
            if isinstance(ebay_result, Exception):
                print('MARKET eBay', type(ebay_result).__name__, flush=True)
                ebay_result = None
            shop_busy = page['status'] not in ('ok', 'empty')
            # An empty successful Shopify page is valid. On an outage keep the
            # paired page for retry instead of silently switching to eBay alone.
            if shop_busy and use_shop:
                ebay_result = None
            ebay_rows = ebay_result.items if ebay_result else []
            # On a partial failure keep only the failed provider at its
            # current position so a retry never rewinds the other source.
            shop_next = shop_cursor if shop_busy else page.get('cursor', '')
            ebay_next = ebay_result.next_offset if ebay_result else (ebay_offset or None)
            busy = shop_busy or (ebay_result is None and bool(ebay_offset))
            following = [0]*len(PARTNERS)
            failed = []
            for i, result in zip(active,extra):
                if isinstance(result,Exception) or result is None:
                    failed.append(i)
                    continue
                group = list(result.items)
                demand.rank(group, counts)
                if PARTNERS[i] == 'aliexpress':
                    group = ali_matches(group, query, TOPICS.get(topic, ''), partner_language(i))
                groups.append(group)
                if result.more and positions[i] < MAX_PAGE[i]:
                    following[i] = positions[i]+1
            # Keep a missed page if any provider can still advance. No
            # infinite "more" button for a disabled or unreachable source.
            if shop_next or ebay_next or any(following) or cursor:
                for i in failed:
                    following[i] = positions[i]
            busy = busy or bool(failed and cursor)
            next_page = market_cursor(shop_next, ebay_next, following)
            rows.extend(dict(row) for row in page['items'])
            if shop_busy:
                wait = max(0, math.ceil(getattr(catalog, 'retry_after', 0) - time.monotonic()))
        else:
            ebay_rows = []
        # Rank within each source so a long first page cannot bury the other.
        groups = [rows, ebay_rows, *groups]
        for group in (rows, ebay_rows):
            demand.rank(group, counts)
        rows = [row for batch in zip_longest(*groups) for row in batch if row is not None]
        items,seen,partner_ids=[],set(),set()
        for row in rows:
            if row['url'] in seen or not https_url(row['url']) or not https_url(row['image']):
                continue
            # A partner may issue a different tracking URL for the same product.
            partner_id = row.get('partner_id')
            if partner_id:
                if partner_id in partner_ids:
                    continue
                partner_ids.add(partner_id)
            seen.add(row['url'])
            items.append({k:row[k] for k in ('title','price','currency','image','url','merchant','scope',
                'partner_id','used_price','price_time','export_market','local_basis') if k in row})
            item = items[-1]
            if row.get('source') == 'etsy':
                item['source'] = 'etsy'
            elif smart:
                item['source'] = ('shopify_catalog' if row.get('shopify') else
                                  'aliexpress' if partner_id else 'ebay')
            if isinstance(row.get('images'), list):
                gallery = photos(row['image'], row['images'])
                if len(gallery) > 1:
                    item['images'] = gallery
            if not smart and row.get('shopify'):
                key = albums.register(row['url'])
                if key:
                    item['album_key'] = key
        for item in items:
            item['scope'] = display_scope(item, market)
            if item.get('local_basis') and item['scope'] == 'local' and market in ('KW','SA'):
                item['local_country'] = market
        items = screen(items)
        if smart:
            return {'items': items}
        if market in ('KW', 'SA'):
            # Keep all other offers, with the original order inside each group.
            items.sort(key=lambda r: (not r.get('local_basis'), r['scope'] != 'local'))
        # Only enrich the public response, never mutate cached provider rows.
        if query and target and not defer_titles:
            # Amazon supplies localized titles directly. Keep its content out of external AI calls.
            await translator.titles([row for row in items if translatable(row)], target)
        payload = dict(items=items, browse=enabled or ebay.auth.enabled or bool(active) or bool(rows))
        # Keep navigation separate from actual offers, counts and cursors.
        if query and not cursor and PARTNERS.index('amazon') not in active:
            link = amazon_search(query, market)
            if link:
                payload['amazon_search'] = link
        if query and not cursor and not any(item.get('source') == 'etsy' for item in items):
            link = etsy_search(query, market)
            if link:
                payload['etsy_search'] = link
        if next_page:
            payload['cursor'] = next_page
        if busy and not items:
            payload['retry'] = True
            if wait:
                payload['retry_after'] = wait
        if not query:
            payload['order'] = demand.order(counts)
        return payload

    return translator
