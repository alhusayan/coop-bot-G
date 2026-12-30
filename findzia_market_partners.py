"""Opt-in Marketplace search. No calls without partner access for the buyer market."""
import asyncio
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import datetime, timezone
import hmac
import json
import os
import re
import time
from urllib.parse import parse_qs, urlencode, urlsplit

import httpx

from findzia_merchant_catalog import MARKETS, https_url, search
from findzia_market_relevance import ali_keywords
from experiment.findzia_shopify_catalog import retry_seconds

# Stable positions in the combined cursor. Never use a cursor as a URL.
PARTNERS = ('amazon', 'aliexpress', 'temu', 'shein', 'etsy')
MAX_PAGE = (10, 100, 8334, 8334, 8334)
FEED_SIZE = 12
AMAZON = dict(US='com', GB='co.uk', CA='ca', MX='com.mx', BR='com.br',
              SA='sa', AE='ae', EG='eg', IT='it', ES='es', FR='fr', DE='de',
              NL='nl', IN='in', TR='com.tr', AU='com.au', JP='co.jp', SG='sg')
# Creators API locale reference. Other stores use their single default language.
AMAZON_LANGUAGES = {
    'AE': ('ar_AE', 'en_AE'), 'SA': ('ar_AE', 'en_AE'), 'EG': ('ar_AE', 'en_AE'),
    'CA': ('fr_CA', 'en_CA'), 'DE': ('de_DE', 'en_GB', 'nl_NL', 'tr_TR'),
    'IN': ('en_IN', 'hi_IN'), 'JP': ('ja_JP', 'en_US', 'zh_CN'),
    'US': ('en_US', 'de_DE', 'es_US', 'ko_KR', 'pt_BR', 'zh_CN'),
}
AUTH = {'3.1':'api.amazon.com', '3.2':'api.amazon.co.uk', '3.3':'api.amazon.co.jp'}
ALI_CURRENCIES = set('USD GBP CAD EUR MXN TRY BRL AUD INR JPY KRW'.split())
ALI_LANGS = set('EN RU PT ES FR ID IT TH JA AR VI TR DE HE KO NL PL'.split())


@dataclass
class Page:
    items: list
    more: bool = False


def settings(source, key):
    return os.getenv('FINDZIA_MARKET_' + source.upper() + '_' + key, '').strip()


def markets(source):
    raw = settings(source, 'MARKETS').upper()
    if raw == '*':
        return set(MARKETS)
    return {v.strip() for v in raw.split(',')} & MARKETS.keys()


def obj(raw):
    return raw if isinstance(raw, dict) else {}


def sequence(raw):
    return raw if isinstance(raw, list) else []


def amount(value):
    value = str(value)
    return value if re.fullmatch(r'[0-9]{1,9}(?:\.[0-9]{1,4})?', value) and float(value)>0 else ''


def offer(source, key, title, url, image, price, currency, **details):
    if not (key and isinstance(title, str) and title.strip() and https_url(url)
            and https_url(image) and amount(price) and currency in MARKETS.values()):
        return None
    return dict(title=title.strip()[:300], merchant=source, price=str(price),
                currency=currency, image=image, url=url, scope='unknown',
                partner_id=source + ':' + str(key), **details)


async def post(client, url, **kwargs):
    async with client.stream('POST', url, **kwargs) as response:
        response.raise_for_status()
        body = bytearray()
        async for part in response.aiter_bytes():
            body.extend(part)
            if len(body) > 2_000_000:
                raise ValueError('oversized')
        return json.loads(body)


def amazon_search(query, market):
    """Plain search link only. Never pass tracking codes or imply delivery eligibility."""
    if (market not in MARKETS or not query.strip() or not query.isprintable()
            or len(query) > 300 or '@' in query or '://' in query
            or settings('amazon', 'SEARCH_LINKS') == '0'):
        return None
    site = market if market in AMAZON else 'US'
    return dict(url='https://www.amazon.' + AMAZON[site] + '/s?' + urlencode({'k': query}),
                international=site != market)


def etsy_search(query, market):
    # Navigation only. No affiliate tags, background requests or location data.
    if (market not in MARKETS or not query.strip() or len(query)>300 or not query.isprintable()
            or re.search(r'@|://|www\.|(?:\d[ .()-]*){8}',query,re.I)
            or settings('etsy','SEARCH_LINKS') == '0'):
        return None
    return dict(url='https://www.etsy.com/search?' + urlencode({'q':query}))


class Amazon:
    name = 'amazon'

    def __init__(self):
        get = lambda key: settings(self.name, key)
        self.client = get('CLIENT_ID')
        self.secret = get('CLIENT_SECRET')
        self.auth = AUTH.get(get('VERSION'))
        self.tags = {k:get('TAG_' + k) for k in AMAZON}
        self.sites = {}
        self.token = ''
        self.until = 0
        # No cross-store aggregation without written permission. An export
        # marketplace must also be explicitly selected for each destination.
        if (self.client and self.secret and self.auth and get('ENABLED') == '1'
                and get('AGGREGATION_APPROVED') == '1'):
            for market in markets(self.name):
                site = market if market in AMAZON else get('EXPORT_' + market).upper()
                if self.tags.get(site):
                    self.sites[market] = site

    async def fetch(self, client, query, market, lang, page):
        if self.until <= time.monotonic():
            data = await post(client, 'https://' + self.auth + '/auth/o2/token',
                              json=dict(client_id=self.client, client_secret=self.secret,
                                        grant_type='client_credentials', scope='creatorsapi::default'))
            token, ttl = data['access_token'], int(data['expires_in'])
            if not re.fullmatch('[!-~]{1,16384}', token) or ttl < 61:
                raise ValueError('authorization')
            self.token, self.until = token, time.monotonic() + min(ttl - 60, 3500)
        site = self.sites[market]
        host = 'www.amazon.' + AMAZON[site]
        body = dict(marketplace=host, partnerTag=self.tags[site], keywords=query,
                    itemPage=page, itemCount=10, condition='Any',
                    resources=['itemInfo.title', 'images.primary.large', 'images.variants.large', 'offersV2.listings.price',
                               'offersV2.listings.availability', 'offersV2.listings.condition'])
        for language in AMAZON_LANGUAGES.get(site, ()):
            if language.split('_')[0] == lang:
                body['languagesOfPreference'] = [language]
                break
        if site != market:
            body['deliveryFlags'] = ['AmazonGlobal']
        headers = {'Authorization':'Bearer ' + self.token, 'x-marketplace':host}
        data = await post(client, 'https://creatorsapi.amazon/catalog/v1/searchItems',
                          headers=headers, json=body)
        result = data['searchResult']
        rows = []
        for record in sequence(result.get('items'))[:10]:
            item = obj(record)
            asin, url = item.get('asin'), https_url(item.get('detailPageURL'))
            if (not re.fullmatch('[A-Z0-9]{10}', str(asin)) or urlsplit(url).hostname != host
                    or asin not in urlsplit(url).path.split('/')
                    or parse_qs(urlsplit(url).query, keep_blank_values=True).get('tag') != [self.tags[site]]):
                continue
            prices = {}
            for listing in sequence(obj(item.get('offersV2')).get('listings')):
                listing = obj(listing)
                if listing.get('violatesMAP') or obj(listing.get('price')).get('violatesMAP'):
                    continue
                kind = str(obj(listing.get('condition')).get('value')).lower()
                money = obj(obj(listing.get('price')).get('money'))
                price = amount(money.get('amount'))
                stock = obj(listing.get('availability')).get('type')
                if (kind in ('new','used') and price and money.get('currency') == MARKETS[site]
                        and stock in ('IN_STOCK','INSTOCK','INSTOCKSCARCE','IN_STOCK_SCARCE')):
                    prices[kind] = min(price, prices.get(kind,price), key=float)
            title = obj(obj(item.get('itemInfo')).get('title')).get('displayValue')
            image = obj(obj(obj(item.get('images')).get('primary')).get('large')).get('url')
            row = offer('Amazon', asin, title, url, image, prices.get('new'), MARKETS[site],
                        used_price=prices.get('used'), export_market=site if site!=market else '',
                        price_time=datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC'))
            if row:
                variants = sequence(obj(item.get('images')).get('variants'))
                row['images'] = [obj(obj(v).get('large')).get('url') for v in variants]
                rows.append(row)
        return Page(rows, bool(result.get('items')) and page*10 < int(result.get('totalResultCount',0)))


# Attribution only. Never use the user agent for authorization or billing.
_native_ios = ContextVar('findzia_native_ios', default=False)
_NATIVE_AGENT = re.compile(rb'Findzia/[^ ]+ CFNetwork/[^ ]+ Darwin/', re.I)


class AffiliateChannel:
    """Keep attribution local through child tasks and streamed responses."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        ua = next((v for k, v in scope.get('headers', ()) if k == b'user-agent'), b'')
        token = _native_ios.set(bool(_NATIVE_AGENT.match(ua)))
        try:
            return await self.app(scope, receive, send)
        finally:
            _native_ios.reset(token)


class AliExpress:
    name = 'aliexpress'

    def __init__(self, *, ios=False):
        get = lambda key: settings(self.name, key)
        self.key, self.secret = get('APP_KEY'), get('APP_SECRET')
        self.tracking = get('TRACKING_ID_IOS' if ios else 'TRACKING_ID')
        self.sites = markets(self.name) if (self.key and self.secret and self.tracking
                                           and get('ENABLED') == '1') else set()

    async def fetch(self, client, query, market, lang, page):
        currency = MARKETS[market] if MARKETS[market] in ALI_CURRENCIES else 'USD'
        params = dict(method='aliexpress.affiliate.product.query', app_key=self.key,
                      sign_method='sha256', timestamp=str(int(time.time()*1000)), format='json',
                      v='2.0', keywords=ali_keywords(query), tracking_id=self.tracking, ship_to_country=market,
                      target_currency=currency, page_no=str(page), page_size='20',
                      target_language=lang.upper() if lang.upper() in ALI_LANGS else 'EN')
        message = ''.join(k+params[k] for k in sorted(params))
        params['sign'] = hmac.digest(self.secret.encode(), message.encode(), 'sha256').hex().upper()
        data = await post(client, 'https://api-sg.aliexpress.com/sync', data=params)
        response = obj(obj(obj(data).get('aliexpress_affiliate_product_query_response')).get('resp_result'))
        if str(response.get('resp_code')) != '200':
            # Report only a short provider status, never a search, link or credential.
            error = obj(obj(data).get('error_response'))
            code = str(response.get('resp_code') or error.get('code') or '-')
            safe = code if re.fullmatch(r'[0-9]{1,8}', code) or code in {
                'IncompleteSignature', 'InvalidAppKey', 'IllegalAccessToken', 'MissingParameter',
                'InsufficientPermission', 'InvalidSignature', 'InvalidTimestamp', 'InvalidParameter',
                'ApiCallLimit', 'InvalidAppKeyOrSecret', 'InvalidApiPath'} else 'unknown'
            print('MARKET AliExpress status', safe, flush=True)
            raise ValueError('provider')
        result = response['result']
        if int(result.get('current_page_no',page)) != page:
            return Page([])
        rows = []
        products = result.get('products')
        records = products if isinstance(products, list) else obj(products).get('product')
        for item in sequence(records)[:20]:
            item = obj(item)
            link = https_url(item.get('promotion_link'))
            host = urlsplit(link).hostname or ''
            key = str(item.get('product_id',''))
            if not (host == 'aliexpress.com' or host.endswith('.aliexpress.com')):
                continue
            if not key.isascii() or not key.isdigit() or len(key)>24:
                continue
            price, code = item.get('target_sale_price'), item.get('target_sale_price_currency')
            if not amount(price) or code not in MARKETS.values():
                # Never pair an original amount with the requested conversion currency.
                price, code = item.get('sale_price'), item.get('sale_price_currency')
            row = offer('AliExpress', key, item.get('product_title'), link,
                        item.get('product_main_image_url'), price, code)
            if row:
                # The affiliate query usually supplies only a destination.
                # Never infer domestic stock from delivery speed, title or currency.
                if market in ('KW', 'SA') and item.get('ship_from_country') == market:
                    row.update(scope='local', local_basis='aliexpress_ship_from')
                extra = item.get('product_small_image_urls')
                row['images'] = sequence(obj(extra).get('string') if isinstance(extra, dict) else extra)
                rows.append(row)
        total = result.get('total_page_no')
        more = page < int(total) if total is not None else page * 20 < int(result.get('total_record_count') or 0)
        return Page(rows, more)


class Live:
    """Keep each source independent, limit requests and combine identical in-flight work."""
    def __init__(self, api, transport=None):
        self.api, self.transport = api, transport
        self.sites = api.sites
        self.pending = {}
        self.after = 0

    async def page(self, query, market, lang, number):
        if (market not in self.sites or not query.isprintable() or len(query)>100
                or '@' in query or '://' in query):
            return Page([])
        key = query, market, lang, number
        if key in self.pending:
            return await asyncio.shield(self.pending[key])
        if self.pending or self.after > time.monotonic():
            return None

        async def fetch():
            self.after = time.monotonic() + 1.05
            try:
                async with asyncio.timeout(3), httpx.AsyncClient(
                        transport=self.transport, timeout=2.7, follow_redirects=False) as client:
                    return await self.api.fetch(client, *key)
            except httpx.HTTPStatusError as exc:
                status = exc.response.status_code
                if status == 401 and isinstance(self.api, Amazon):
                    self.api.until = 0
                delay = 300 if status in (401,403) else 10
                if status == 429:
                    delay = max(30, retry_seconds(exc.response.headers.get('Retry-After'),6))
                self.after = time.monotonic() + delay
                print('MARKET partner', self.api.name, status, flush=True)
            except (TimeoutError, httpx.HTTPError, OSError, ValueError, TypeError,
                    AttributeError, KeyError, OverflowError) as exc:
                self.after = time.monotonic() + 10
                print('MARKET partner', self.api.name, type(exc).__name__, flush=True)
            finally:
                self.pending.pop(key, None)
            return None
        self.pending[key] = asyncio.create_task(fetch())
        return await asyncio.shield(self.pending[key])


class AliExpressChannels:
    """Isolate in-flight requests and signed promotion links across channels."""
    def __init__(self):
        self.web = Live(AliExpress())
        self.ios = Live(AliExpress(ios=True))
        self.sites = self.web.sites | self.ios.sites

    async def page(self, query, market, lang, number):
        client = self.ios if _native_ios.get() else self.web
        return await client.page(query, market, lang, number)


class Feed:
    """Destination-specific, licensed product exports. Search never fetches a URL."""
    def __init__(self, path, name):
        self.path, self.name = path, name
        self.sites = markets(name) if settings(name, 'ENABLED') == '1' else set()

    async def page(self, query, market, lang, number):
        if market not in self.sites:
            return Page([])
        rows = await asyncio.to_thread(search, self.path, query, market, FEED_SIZE+1,
                                       source=self.name, offset=(number-1)*FEED_SIZE)
        items = []
        if self.name == 'etsy':
            # Direct links in the licensed export have no affiliate relationship.
            for product in rows[:FEED_SIZE]:
                items.append(dict(merchant='Etsy', source='etsy', scope='global',
                                  **{k:product[k] for k in ('title','url','image','price','currency')}))
            return Page(items, len(rows)>FEED_SIZE)
        label = {'temu':'Temu', 'shein':'SHEIN', 'aliexpress':'AliExpress'}[self.name]
        for product in rows[:FEED_SIZE]:
            row = offer(label, product['id'],
                        product['title'], product['url'], product['image'],
                        product['price'], product['currency'])
            if row:
                items.append(row)
        return Page(items, len(rows)>FEED_SIZE)


def providers(path):
    # Pick a single source for the entire pagination session. Do not splice
    # feed offsets into live API pages on a timeout, or make paid requests.
    if settings('aliexpress', 'MODE') == 'feed':
        ali = Feed(path, 'aliexpress')
    elif settings('aliexpress', 'TRACKING_ID_IOS'):
        ali = AliExpressChannels()
    else:
        ali = Live(AliExpress())
    return (Live(Amazon()), ali, Feed(path,'temu'), Feed(path,'shein'), Feed(path,'etsy'))
