"""Marketplace-only credentials and eBay Browse search."""
import asyncio
from contextlib import closing
from copy import copy
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import sqlite3
import time
from urllib.parse import urlsplit

import httpx

from experiment.findzia_shopify_catalog import ShopifyCatalog, retry_seconds
from findzia_merchant_catalog import MARKETS, https_url


def _ebay_key(value):
    # Ignore paste artifacts around an ASCII eBay key, never edit its contents.
    value = value.strip('\u200e\u200f\u200b\ufeff').strip()
    if len(value) > 2 and value[0] in ("'", '"') and value[0] == value[-1]:
        value = value[1:-1].strip()
    return value


def _ebay_setup(app, cert):
    # Only a configuration hint. eBay itself decides whether keys are valid.
    if '-SBX-' in app or cert.startswith('SBX-'):
        return 'sandbox_key'
    if not re.fullmatch('[a-zA-Z0-9-]+', app) or '-PRD-' not in app:
        return 'check_app_id'
    if not re.fullmatch('PRD-[a-zA-Z0-9-]+', cert):
        return 'check_cert_id'
    return 'production_format'


def _ebay_code(data):
    """Never log credentials, queries, links, free-text errors or parameters."""
    if not isinstance(data, dict):
        return '-'
    if data.get('error') in ('invalid_client', 'invalid_scope', 'invalid_request',
                             'unauthorized_client', 'unsupported_grant_type'):
        return data['error']
    issues = data.get('errors') or data.get('warnings')
    if isinstance(issues, list) and issues and isinstance(issues[0], dict):
        code = str(issues[0].get('errorId'))
        if re.fullmatch('[0-9]{1,8}', code):
            return code
    return '-'


class MarketToken:
    """Only send each provider's credentials to its fixed token endpoint."""

    def __init__(self, provider):
        if provider not in ('SHOPIFY', 'EBAY'):
            raise ValueError('unknown provider')
        self.provider = provider
        prefix = 'FINDZIA_MARKET_' + provider + '_'
        self.client_id = os.getenv(prefix + 'CLIENT_ID', '').strip()
        self.secret = os.getenv(prefix + 'CLIENT_SECRET', '').strip()
        if provider == 'EBAY':
            self.client_id = _ebay_key(self.client_id)
            self.secret = _ebay_key(self.secret)
        self.enabled = (os.getenv(prefix + 'ENABLED') == '1'
                        and bool(self.client_id and self.secret))
        self.lock = asyncio.Lock()
        self.token = ''
        self.expires = self.blocked = 0

    async def bearer(self, client):
        if not self.enabled:
            return ''
        async with self.lock:
            now = time.monotonic()
            if now < self.blocked:
                return ''
            if now < self.expires:
                return self.token
            self.blocked = now + 60
            async with asyncio.timeout(1.8):
                if self.provider == 'SHOPIFY':
                    response = await client.post('https://api.shopify.com/auth/access_token',
                        json=dict(grant_type='client_credentials', client_id=self.client_id,
                                  client_secret=self.secret))
                else:
                    response = await client.post('https://api.ebay.com/identity/v1/oauth2/token',
                        auth=(self.client_id, self.secret),
                        data=dict(grant_type='client_credentials', scope='https://api.ebay.com/oauth/api_scope'))
            if response.status_code == 429:
                delay = retry_seconds(response.headers.get('Retry-After'), 6)
                self.blocked = max(self.blocked, time.monotonic() + delay)
            if self.provider == 'EBAY' and response.is_error:
                try:
                    code = _ebay_code(response.json())
                except ValueError:
                    code = '-'
                if code == 'invalid_client':
                    self.blocked = max(self.blocked, time.monotonic() + 300)
                print('MARKET_EBAY token', response.status_code, code, flush=True)
            response.raise_for_status()
            data = response.json()
            token = data.get('access_token')
            raw_ttl = data.get('expires_in', 3600)
            if not str(raw_ttl).isascii() or not str(raw_ttl).isdigit():
                raise ValueError('invalid token lifetime')
            ttl = int(raw_ttl)
            if not isinstance(token, str) or not re.fullmatch(r'[!-~]{1,16384}', token) or ttl <= 60:
                raise ValueError('invalid token response')
            self.token = token
            self.expires = now + min(3600, ttl) - 60
            self.blocked = 0
            return token

    def reject(self, token):
        if token and self.token == token:
            self.token = ''
            self.expires = 0
            self.blocked = time.monotonic() + 60


def marketplace_catalog(catalog):
    # The wallet-backed search shares the original anonymous client. Keep
    # separate cooldowns only when the Marketplace has its own API quota.
    auth = MarketToken('SHOPIFY')
    if not auth.enabled or not isinstance(catalog, ShopifyCatalog):
        return catalog
    market = copy(catalog)
    market.market_auth = auth
    market.inflight = market.throttles = 0
    market.retry_after = 0.0
    return market


EBAY_PAGE_SIZE = 24
EBAY_RESULT_LIMIT = 10_000


@dataclass
class EbayPage:
    items: list
    next_offset: int | None = None


def ebay_items(data, market=None):
    # Browse returns warnings for ignored filters. Do not guess the destination.
    if data.get('warnings') or data.get('errors'):
        return []
    rows, seen = [], set()
    for item in (data.get('itemSummaries') or [])[:EBAY_PAGE_SIZE]:
        if (not isinstance(item, dict) or not isinstance(item.get('buyingOptions'), list)
                or 'FIXED_PRICE' not in item['buyingOptions']):
            continue
        price, image = item.get('price'), item.get('image')
        if not isinstance(price, dict) or not isinstance(image, dict):
            continue
        amount = str(price.get('value', ''))
        currency = price.get('currency')
        title = item.get('title')
        url = https_url(item.get('itemWebUrl'))
        photo = https_url(image.get('imageUrl'))
        parsed = urlsplit(url)
        if (not isinstance(title, str) or not title.strip() or not photo
                or parsed.hostname not in ('www.ebay.com', 'ebay.com')
                or not re.fullmatch(r'/itm/(?:[^/]+/)?[0-9]+/?', parsed.path)
                or urlsplit(photo).hostname != 'i.ebayimg.com'
                or not re.fullmatch(r'[0-9]{1,9}(?:\.[0-9]{1,4})?', amount) or float(amount) <= 0
                or not isinstance(currency, str) or not re.fullmatch('[A-Z]{3}', currency)):
            continue
        key = parsed.path.rstrip('/').split('/')[-1]
        if key in seen:
            continue
        seen.add(key)
        rows.append(dict(title=title.strip()[:300], merchant='eBay', price=amount,
                         currency=currency, url=url, image=photo, scope='unknown'))
        # Location of this particular listing, never the seller's address.
        location = item.get('itemLocation')
        options = item.get('shippingOptions')
        if (market in ('KW', 'SA') and isinstance(location, dict)
                and location.get('country') == market
                and isinstance(options, list)
                and any(isinstance(o, dict) and (o.get('type') == 'SHIPPING' or
                    (not o.get('type') and o.get('shippingCostType') in ('FIXED', 'CALCULATED')))
                    for o in options)):
            rows[-1].update(scope='local', local_basis='ebay_item_location')
        extra = item.get('additionalImages')
        if isinstance(extra, list):
            rows[-1]['images'] = [entry['imageUrl'] for entry in extra if isinstance(entry, dict)
                                  and https_url(entry.get('imageUrl'))
                                  and urlsplit(entry['imageUrl']).hostname == 'i.ebayimg.com']
    return rows


class EbayBrowse:
    endpoint = 'https://api.ebay.com/buy/browse/v1/item_summary/search'
    daily_cap = 4500

    def __init__(self, store_path, *, transport=None):
        self.auth = MarketToken('EBAY')
        if self.auth.enabled:
            print('MARKET_EBAY configuration',
                  _ebay_setup(self.auth.client_id, self.auth.secret), flush=True)
        self.path = Path(store_path).parent / 'market-ebay-budget.sqlite3'
        self.transport = transport
        self.blocked = 0
        self.pending = {}

    def reserve(self, optional=False):
        # Atomic even across restarts on the same volume. No query or user data.
        now = int(time.time())
        with closing(sqlite3.connect(self.path, timeout=.2)) as db, db:
            db.execute('BEGIN IMMEDIATE')
            db.execute('CREATE TABLE IF NOT EXISTS calls (stamp INTEGER NOT NULL)')
            db.execute('DELETE FROM calls WHERE stamp <= ?', (now - 86400,))
            # Keep the last third of the rolling budget for ordinary pages.
            limit = self.daily_cap * 2 // 3 if optional else self.daily_cap
            if db.execute('SELECT COUNT(*) FROM calls').fetchone()[0] >= limit:
                return False
            db.execute('INSERT INTO calls VALUES (?)', (now,))
            return True

    async def search(self, query, market, offset=0, *, local_first=False) -> EbayPage | None:
        # None means temporarily unavailable. An empty page is a completed search.
        if (not self.auth.enabled or market not in MARKETS or not 1 <= len(query) <= 100
                or not query.isprintable() or '@' in query or '://' in query
                or not 0 <= offset < EBAY_RESULT_LIMIT or offset % EBAY_PAGE_SIZE):
            return None
        if time.monotonic() < self.blocked:
            return None
        local_first = local_first and market in ('KW', 'SA') and offset == 0
        key = market, query, offset, local_first
        if key in self.pending:
            return await asyncio.shield(self.pending[key])
        if len(self.pending) >= 2:
            return None

        async def run():
            try:
                async with asyncio.timeout(5.5):
                    return await self.fetch(query, market, offset, local_first=local_first)
            except (TimeoutError, httpx.HTTPError, OSError, sqlite3.Error, ValueError,
                    TypeError, OverflowError, AttributeError, KeyError) as exc:
                if not isinstance(exc, httpx.HTTPStatusError):
                    print('MARKET_EBAY failed', type(exc).__name__, flush=True)
                self.blocked = max(self.blocked, time.monotonic() + 10)
                return None
            finally:
                self.pending.pop(key, None)

        self.pending[key] = asyncio.create_task(run())
        return await asyncio.shield(self.pending[key])

    async def fetch(self, query, market, offset, *, local_first=False):
        async with httpx.AsyncClient(transport=self.transport, timeout=4.5,
                                     follow_redirects=False) as client:
            token = await self.auth.bearer(client)
            if not token or time.monotonic() < self.blocked:
                return None
            if not await asyncio.to_thread(self.reserve):
                print('MARKET_EBAY quota reached', flush=True)
                self.blocked = time.monotonic() + 60
                return None
            general = self._page(client, token, query, market, offset)
            if not local_first:
                return await general

            async def nearby():
                try:
                    async with asyncio.timeout(3):
                        if await asyncio.to_thread(self.reserve, optional=True):
                            return await self._page(client, token, query, market, 0, domestic=True)
                except (TimeoutError, httpx.HTTPError, OSError, sqlite3.Error, ValueError,
                        TypeError, AttributeError, KeyError, OverflowError):
                    pass
                return None

            nearby_task = asyncio.create_task(nearby())
            try:
                page = await general
                local = await nearby_task
            finally:
                if not nearby_task.done():
                    nearby_task.cancel()
                    await asyncio.gather(nearby_task, return_exceptions=True)
            if page is None or not local or not local.items:
                return page
            # Ignore changes in slug and tracking parameters for the same item.
            def listing(row):
                return urlsplit(row['url']).path.rstrip('/').split('/')[-1]
            ids = {listing(row) for row in local.items}
            rows = local.items + [row for row in page.items if listing(row) not in ids]
            return EbayPage(rows, page.next_offset)

    async def _page(self, client, token, query, market, offset, *, domestic=False):
        params = dict(q=query, limit=EBAY_PAGE_SIZE, offset=offset,
                      filter='buyingOptions:{FIXED_PRICE},deliveryCountry:' + market)
        if domestic:
            params['filter'] += ',itemLocationCountry:' + market
            params['limit'] = 6
        headers = {'Authorization': 'Bearer ' + token, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US'}
        async with client.stream('GET', self.endpoint, params=params, headers=headers) as response:
            if response.status_code == 429:
                print('MARKET_EBAY browse 429', flush=True)
                delay = retry_seconds(response.headers.get('Retry-After'), 6)
                self.blocked = max(self.blocked, time.monotonic() + delay)
                return None
            if response.status_code == 401:
                self.auth.reject(token)
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body.extend(chunk)
                if len(body) > 2_000_000:
                    print('MARKET_EBAY oversized', response.status_code, flush=True)
                    return None
            if not response.is_success:
                try:
                    code = _ebay_code(json.loads(body))
                except ValueError:
                    code = '-'
                print('MARKET_EBAY browse', response.status_code, code, flush=True)
                response.raise_for_status()
            data = json.loads(body)
            rows = ebay_items(data, market)
            if domestic:
                eligible = [r for r in rows if r.get('local_basis')][:6]
                print('DISCOVER eBay local', market, len(eligible), _ebay_code(data), flush=True)
                return EbayPage(eligible)
            # Never follow a returned URL. Keep the same filters and advance by
            # the requested page size, even when validation dropped some items.
            following = offset + EBAY_PAGE_SIZE
            more = (data.get('next') and following < EBAY_RESULT_LIMIT
                    and not data.get('warnings') and not data.get('errors'))
            print('MARKET_EBAY results', len(data.get('itemSummaries') or []),
                  len(rows), _ebay_code(data), 'offset', offset, flush=True)
            return EbayPage(rows, following if more else None)
