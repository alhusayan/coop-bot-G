"""Free public product search: approved local listings only; no paid provider or wallet."""
import asyncio
from collections import OrderedDict, deque
from decimal import Decimal, InvalidOperation
import json
import os
from pathlib import Path
from findzia_merchant_catalog import MARKETS, search as merchant_search
from experiment.findzia_market_evidence import MerchantMarkets
import re
import time

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.requests import ClientDisconnect


def install_free_shopping(app, store, markets, catalog_path=None):
    catalog_path = catalog_path or os.environ.get('FINDZIA_MERCHANT_CATALOG_DB', str(Path(getattr(store, 'path', '/data/findzia-listings.sqlite3')).parent / 'findzia-merchant-catalog.sqlite3'))
    allowed = {k.lower(): v for k, v in markets.items() if k.upper() != 'CN'}
    visitors, global_calls = OrderedDict(), deque()
    slots = asyncio.Semaphore(4)

    def reply(data, status=200):
        return JSONResponse(data, status_code=status, headers={'Cache-Control': 'no-store'})

    def permit(ip):
        now = time.monotonic()
        q = visitors.setdefault(ip, deque())
        for bucket in (q, global_calls):
            while bucket and bucket[0] <= now - 60:
                bucket.popleft()
        if len(q) >= 60 or len(global_calls) >= 300:
            return False
        q.append(now); global_calls.append(now); visitors.move_to_end(ip)
        while len(visitors) > 2048:
            visitors.popitem(last=False)
        return True

    def lookup(query, country):
        items = []
        for row in store.find('product', country, query)[:12]:
            key = row.get('id')
            title = row.get('title')
            if (not isinstance(key, str) or not re.fullmatch(r'[a-f0-9]{32}', key)
                    or not isinstance(title, str) or not title.strip()
                    or row.get('kind') != 'product' or row.get('country') != country
                    or row.get('currency') != allowed[country]):
                continue
            try:
                price = Decimal(str(row.get('price')))
                if not price.is_finite() or price <= 0 or price > 100000000:
                    continue
            except (InvalidOperation, TypeError, ValueError):
                continue
            items.append(dict(id=key, title=title[:300], price=str(price), currency=allowed[country]))
        return items

    evidence = MerchantMarkets(MARKETS)

    def lookup_v2(query, country):
        merchant = merchant_search(catalog_path, query, country)
        listings = lookup(query, country) if store.ready else []
        def remote(item):
            scope = item.get('scope') or item.get('market_scope') or evidence.classify(item, country)['market_scope']
            return scope != 'local'
        return (listings + sorted(merchant, key=remote))[:12]

    @app.post('/api/free-shopping/v2')
    @app.post('/api/free-shopping')
    async def free_shopping(request: Request):
        v2 = request.url.path.endswith('/v2')
        if not v2 and not store.ready:
            return reply({'ok': False, 'error': 'unavailable'}, 503)
        ip = request.client.host if request.client else 'unknown'
        if not permit(ip) or slots.locked():
            return reply({'ok': False, 'error': 'rate_limit'}, 429)
        try:
            body = bytearray()
            async for chunk in request.stream():
                if len(body) + len(chunk) > 4096:
                    return reply({'ok': False, 'error': 'invalid_request'}, 413)
                body.extend(chunk)
            data = json.loads(body)
            if not isinstance(data, dict) or set(data) != {'query', 'country'}:
                raise ValueError('invalid')
            query, country = data['query'], data['country']
            if not isinstance(query, str) or not isinstance(country, str):
                raise ValueError('invalid')
            query, country = ' '.join(query.split()), country.lower()
            if not 2 <= len(query) <= 180 or country not in allowed:
                raise ValueError('invalid')
        except (ValueError, TypeError, UnicodeError, ClientDisconnect):
            return reply({'ok': False, 'error': 'invalid_request'}, 400)
        # Only bounded SQLite lookup; never call other search engines on miss.
        if slots.locked():
            return reply({'ok': False, 'error': 'rate_limit'}, 429)
        await slots.acquire()
        task = asyncio.create_task(asyncio.to_thread(lookup_v2 if v2 else lookup, query, country))
        task.add_done_callback(lambda _: slots.release())
        try:
            return reply({'ok': True, 'items': await asyncio.shield(task)})
        except Exception:
            return reply({'ok': False, 'error': 'unavailable'}, 503)
