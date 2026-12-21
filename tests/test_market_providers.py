import asyncio
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx

import findzia_discover
from findzia_market_providers import EbayBrowse, ebay_items, marketplace_catalog
from findzia_one_catalog import OneCatalog


def enabled(name):
    return {'FINDZIA_MARKET_' + name + '_' + k: v for k, v in
            dict(ENABLED='1', CLIENT_ID='sample', CLIENT_SECRET='example-only').items()}


def product():
    return dict(buyingOptions=['FIXED_PRICE'], title='Foldable barbecue grill',
                itemWebUrl='https://www.ebay.com/itm/123456789012?var=55',
                image={'imageUrl': 'https://i.ebayimg.com/images/grill.jpg'},
                price={'value': '45.99', 'currency': 'USD'})


class Providers(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.folder = TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.path = Path(self.folder.name) / 'listings.db'
        self.requests = []
        self.browse = httpx.Response(200, json={'itemSummaries':[product()]})
        self.environment = patch.dict(os.environ, enabled('EBAY'), clear=True)
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def handle(self, request):
        self.requests.append(request)
        self.assertEqual(request.url.host, 'api.ebay.com')
        if request.url.path == '/identity/v1/oauth2/token':
            self.assertTrue(request.headers['authorization'].startswith('Basic '))
            self.assertIn(b'grant_type=client_credentials', request.content)
            return httpx.Response(200, json={'access_token':'sample-token', 'expires_in':7200})
        self.assertEqual(request.url.path, '/buy/browse/v1/item_summary/search')
        self.assertEqual(request.headers['authorization'], 'Bearer sample-token')
        self.assertEqual(request.headers['x-ebay-c-marketplace-id'], 'EBAY_US')
        return self.browse

    def ebay(self):
        return EbayBrowse(self.path, transport=httpx.MockTransport(self.handle))

    async def test_invalid_client_cooldown_and_redacted_diagnostics(self):
        keys = {'FINDZIA_MARKET_EBAY_CLIENT_ID': '"test-app-PRD-example"',
                'FINDZIA_MARKET_EBAY_CLIENT_SECRET': '\u200ePRD-example-secret\u200f'}
        def reject(request):
            self.requests.append(request)
            return httpx.Response(401, json={'error': 'invalid_client',
                                           'error_description': 'do-not-log'})
        with patch.dict(os.environ, keys), patch('builtins.print') as log:
            client = EbayBrowse(self.path, transport=httpx.MockTransport(reject))
            self.assertEqual(client.auth.client_id, 'test-app-PRD-example')
            self.assertEqual(client.auth.secret, 'PRD-example-secret')
            self.assertFalse(await client.search('headphones', 'KW'))
            self.assertGreater(client.auth.blocked - time.monotonic(), 290)
            client.blocked = 0
            self.assertFalse(await client.search('headphones', 'US'))
            self.assertEqual(len(self.requests), 1)
            self.assertEqual([call.args for call in log.call_args_list], [
                ('MARKET_EBAY configuration', 'production_format'),
                ('MARKET_EBAY token', 401, 'invalid_client')])

    async def test_default_off_no_credentials_no_network(self):
        with patch.dict(os.environ, {}, clear=True):
            client = self.ebay()
            self.assertFalse(await client.search('grill','KW'))
            self.assertFalse(self.requests)
            self.assertFalse(client.path.exists())
        with patch.dict(os.environ, {'FINDZIA_MARKET_EBAY_CLIENT_SECRET':''}):
            self.assertFalse(self.ebay().auth.enabled)

    async def test_concurrent_calls_share_one_request_then_enforce_persistent_quota(self):
        client = self.ebay()
        client.daily_cap = 1
        results = await asyncio.gather(*(client.search('grill','KW') for _ in range(24)))
        self.assertTrue(all(r and r[0]['merchant']=='eBay' for r in results))
        self.assertEqual(len(self.requests),2)
        second = self.ebay()
        second.daily_cap = 1
        self.assertFalse(await second.search('other','KW'))
        self.assertEqual(sum(r.method=='GET' for r in self.requests),1)
        self.assertFalse(client.pending)
        self.assertNotIn(b'grill',client.path.read_bytes())

    async def test_ebay_rate_limits_and_no_sensitive_or_invalid_query(self):
        client = self.ebay()
        for q, market in [('grill','xx'),('me@example.com','KW'),('x'*101,'KW')]:
            self.assertFalse(await client.search(q,market))
        self.assertFalse(self.requests)
        self.browse=httpx.Response(429,headers={'Retry-After':'120'})
        self.assertFalse(await client.search('grill','KW'))
        self.assertGreater(client.blocked - time.monotonic(),119)
        self.assertFalse(await client.search('grill','US'))
        self.assertEqual(len(self.requests),2)

    async def test_unauthorized_invalidates_and_does_not_loop(self):
        client = self.ebay()
        self.browse=httpx.Response(401)
        self.assertFalse(await client.search('grill','KW'))
        self.assertFalse(client.auth.token)
        self.assertFalse(await client.search('grill','KW'))
        self.assertEqual(len(self.requests),2)

    def test_filter_and_link_validation(self):
        valid = product()
        bad = [dict(valid,**override) for override in [
            dict(price={'value':'NaN','currency':'USD'}),dict(price={'value':'0','currency':'USD'}),
            dict(itemWebUrl='https://www.ebay.com.fake.test/itm/123456789012'),
            dict(image={'imageUrl':'https://fake.test/image.jpg'}),dict(buyingOptions=['AUCTION'])]]
        data = dict(itemSummaries=bad+[valid,valid])
        result = ebay_items(data)
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]['url'],valid['itemWebUrl'])
        self.assertEqual(result[0]['scope'],'unknown')
        self.assertFalse(ebay_items(dict(data,warnings=[{'message':'filter not supported'}])))

    def test_foldable_grills_also_searches_ebay_when_shopify_is_empty(self):
        ebay = self.ebay()
        status = 'rate_limited'
        async def lookup(query,country,lang,**kw):
            return dict(items=[],status=status)
        app = FastAPI()
        provider=SimpleNamespace(enabled=lambda:True,discover=lookup,retry_after=time.monotonic()+8)
        with patch.object(findzia_discover, 'EbayBrowse', return_value=ebay):
            findzia_discover.install(app,SimpleNamespace(path=self.path),{'kw':'KWD'},lambda x:x,provider)
        with TestClient(app) as client:
            def get(**extra):
                return client.get('/api/listings/discover',params=dict(country='KW',lang='ar',
                    topic='outdoors.bbq.grills',filters='outdoor:foldable',**extra)).json()
            result=get()
            self.assertEqual(result['items'][0]['merchant'],'eBay')
            self.assertEqual(result['items'][0]['scope'],'global')
            self.assertNotIn('retry',result)
            self.assertNotIn('cursor',result)
            params = self.requests[-1].url.params
            self.assertEqual(params['q'],'barbecue grill Foldable')
            self.assertEqual(params['filter'],'buyingOptions:{FIXED_PRICE},deliveryCountry:KW')
            self.assertTrue(get(cursor='shopify-page')['retry'])
            status='ok'
            self.assertEqual(get()['items'][0]['merchant'],'eBay')
            self.assertEqual(len(self.requests),3)
            status='busy'
            self.browse=httpx.Response(503)
            self.assertTrue(get()['retry'])
            self.assertEqual(len(self.requests),4)

    def test_parallel_search_interleaves_both_sources_and_preserves_cursor(self):
        ebay = self.ebay()
        shop_started, ebay_started = asyncio.Event(), asyncio.Event()
        calls = []
        async def lookup(query, country, lang, **kw):
            shop_started.set()
            await asyncio.wait_for(ebay_started.wait(), 1)
            return dict(status='ok', cursor='' if kw else 'next', items=[
                dict(title='Grill', store='Shop', in_stock=True, destination_country=country,
                     price_amount='22', currency='USD', image='https://shop.example/g.jpg',
                     url='https://shop.example/' + str(i)) for i in [1, 2]])
        async def search(query, country):
            calls.append((query,country))
            ebay_started.set()
            await asyncio.wait_for(shop_started.wait(), 1)
            if len(calls)>1:
                raise RuntimeError('one source down')
            return ebay_items({'itemSummaries':[product()]})
        ebay.search = search
        provider = SimpleNamespace(enabled=lambda:True,discover=lookup)
        app = FastAPI()
        with patch.object(findzia_discover, 'EbayBrowse', return_value=ebay):
            findzia_discover.install(app,SimpleNamespace(path=self.path),{'us':'USD'},lambda x:x,provider)
        with TestClient(app) as client:
            def get(**extra):
                return client.get('/api/listings/discover',params=dict(country='US',q='grill',**extra)).json()
            client.get('/api/listings/discover',params={'country':'US'})
            self.assertEqual(calls, [])
            first = get()
            self.assertEqual([row['merchant'] for row in first['items']], ['Shop','eBay','Shop'])
            self.assertEqual(first['cursor'],'next')
            self.assertEqual(len(get(cursor='next')['items']),2)
            self.assertEqual(calls,[('grill','US')])
            self.assertEqual(len(get()['items']),2)
            self.assertEqual(len(calls),2)

    def test_ebay_independent_of_shopify_cache_and_configuration(self):
        for enabled_shop in (True, False):
            ebay = self.ebay()
            self.requests.clear()
            calls = []
            async def lookup(query, country, lang):
                calls.append(query)
                return dict(status='ok', items=[dict(title='Grill', store='Shop', in_stock=True,
                    destination_country=country, price_amount='22', currency='USD',
                    image='https://shop.example/g.jpg', url='https://shop.example/grill')])
            app = FastAPI()
            provider = SimpleNamespace(enabled=lambda:enabled_shop, discover=lookup)
            with patch.object(findzia_discover, 'EbayBrowse', return_value=ebay):
                findzia_discover.install(app,SimpleNamespace(path=self.path),{'kw':'KWD'},lambda x:x,provider)
            with TestClient(app) as client:
                for _ in range(2):
                    result = client.get('/api/listings/discover?country=KW&topic=outdoors.bbq.grills').json()
                    self.assertEqual([r['merchant'] for r in result['items']],
                                     ['Shop','eBay'] if enabled_shop else ['eBay'])
            self.assertEqual(len(calls), int(enabled_shop))
            self.assertEqual(len([r for r in self.requests if r.method=='GET']), 2)

    async def test_token_scoped_to_market_only(self):
        def handle(request):
            self.requests.append(request)
            if request.url.host=='api.shopify.com':
                self.assertEqual(request.url.path,'/auth/access_token')
                self.assertEqual(json.loads(request.content)['grant_type'],'client_credentials')
                return httpx.Response(200,json={'access_token':'sample-market-token'})
            self.assertEqual(request.url.host,'catalog.shopify.com')
            return httpx.Response(200,json={'result':{'structuredContent':{'products':[]}}})
        original=OneCatalog(['kw'],lambda x:'',transport=httpx.MockTransport(handle))
        self.assertIs(marketplace_catalog(original),original)
        with patch.dict(os.environ,enabled('SHOPIFY')):
            market=marketplace_catalog(original)
        self.assertIsNot(market,original)
        await market.discover('grill','KW','ar')
        await market.discover('bag','KW','en')
        await original._search('grill','KW','ar')
        self.assertEqual([r.headers.get('authorization') for r in self.requests],
                         [None,'Bearer sample-market-token','Bearer sample-market-token',None])
        self.assertIsNone(original.market_auth)
