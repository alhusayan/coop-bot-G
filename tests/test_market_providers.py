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
from findzia_market_providers import EbayBrowse, EbayPage, ebay_items, marketplace_catalog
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
        self.assertTrue(all(r and r.items[0]['merchant']=='eBay' for r in results))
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

    async def test_ebay_domestic_stock_and_destination_are_independent(self):
        for country, abroad in [('KW','SA'),('SA','KW')]:
            item = dict(product(), itemLocation={'country':country},
                        shippingOptions=[{'shippingCostType':'FIXED'}])
            for example in [dict(item,itemLocation={'country':abroad}),
                            dict(item,itemLocation={}),dict(item,shippingOptions=[]),
                            dict(item,shippingOptions=[{'type':'PICKUP'}])]:
                row = ebay_items({'itemSummaries':[example]}, country)[0]
                self.assertNotIn('local_basis', row)
            row = ebay_items({'itemSummaries':[item]}, country)[0]
            self.assertEqual((row['local_basis'],row['scope']),('ebay_item_location','local'))
            self.assertFalse(ebay_items(dict(itemSummaries=[item],warnings=[{}]),country))
            self.browse = httpx.Response(200,json=dict(itemSummaries=[item],next='more'))
            self.requests.clear()
            page = await self.ebay().search('grill',country,local_first=True)
            self.assertEqual(len(page.items),1)
            self.assertEqual(page.next_offset,24)
            self.assertCountEqual([r.url.params['filter'] for r in self.requests if r.method=='GET'],
                [f'buyingOptions:{{FIXED_PRICE}},deliveryCountry:{country}'+extra
                 for extra in ('',',itemLocationCountry:'+country)])

    async def test_bad_domestic_response_preserves_general_and_quota(self):
        def handle(request):
            if 'itemLocationCountry' in request.url.params.get('filter',''):
                return httpx.Response(400,json={'errors':[{'errorId':12002}]})
            return self.handle(request)
        ebay = EbayBrowse(self.path,transport=httpx.MockTransport(handle))
        page = await ebay.search('grill','KW',local_first=True)
        self.assertEqual(len(page.items),1)
        self.assertFalse(ebay.blocked)
        ebay.daily_cap = 3
        self.assertFalse(ebay.reserve(optional=True))
        self.assertTrue(ebay.reserve())
        self.assertFalse(ebay.reserve())

    async def test_shopify_shipping_filters_and_physical_variants(self):
        requests = []
        def handle(request):
            catalog = json.loads(request.content)['params']['arguments']['catalog']
            requests.append(catalog)
            local = 'ships_from' in catalog['filters']
            def product(key, shipping):
                return {'id':key,'title':'Grill','variants':[{
                    'url':'https://store.example/products/'+key,'availability':{'available':True},
                    'price':{'currency':'USD','amount':2300},'requires':{'shipping':shipping},
                    'media':[{'type':'image','url':'https://store.example/g.jpg'}]}]}
            products = [product('local',True),product('download',False),product('missing',None)] if local else [
                        product('global',True), product('local',True)]
            return httpx.Response(200,json={'result':{'structuredContent':{
                'products':products,'pagination':{'has_next_page':True,'cursor':'local' if local else 'general'}}}})
        shop = OneCatalog(['kw','sa','us'],lambda x:'',transport=httpx.MockTransport(handle))
        pages = findzia_discover.MarketPages(shop)
        for market in ('KW','SA'):
            requests.clear()
            first = await pages.fetch('grill',market,'en','')
            self.assertEqual(first['cursor'],'general')
            self.assertEqual([row.get('local_basis') for row in first['items']],['shopify_ships_from',None])
            self.assertEqual([row['scope'] for row in first['items']],['local','unknown'])
            self.assertEqual(len(requests),2)
            self.assertTrue(all(r['filters']['ships_to']=={'country':market} for r in requests))
            self.assertIn([{'country':market}],[r['filters'].get('ships_from') for r in requests])
            await pages.fetch('grill',market,'en','general')
            self.assertEqual(len(requests),3)
            self.assertNotIn('ships_from',requests[-1]['filters'])
        requests.clear()
        await pages.fetch('grill','US','en','')
        self.assertEqual(len(requests),1)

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
            self.assertEqual(result['items'], [])
            self.assertTrue(result['retry'])
            self.assertNotIn('cursor',result)
            params = next(r.url.params for r in self.requests if r.method=='GET' and 'itemLocationCountry' not in r.url.params['filter'])
            self.assertEqual(params['q'],'barbecue grill Foldable')
            self.assertEqual(params['filter'],'buyingOptions:{FIXED_PRICE},deliveryCountry:KW')
            self.assertTrue(get(cursor='shopify-page')['retry'])
            status='ok'
            self.assertEqual(get()['items'][0]['merchant'],'eBay')
            self.assertEqual(len(self.requests),5)
            status='busy'
            self.browse=httpx.Response(503)
            self.assertTrue(get()['retry'])
            self.assertIn(len(self.requests),(6,7))  # an immediate 503 can cancel the extra local lookup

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
        async def search(query, country, offset):
            self.assertEqual(offset, 0)
            calls.append((query,country))
            ebay_started.set()
            await asyncio.wait_for(shop_started.wait(), 1)
            if len(calls)>1:
                raise RuntimeError('one source down')
            return EbayPage(ebay_items({'itemSummaries':[product()]}))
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

    def test_both_providers_page_then_ebay_finishes_alone(self):
        ebay = self.ebay()
        shop_calls = []
        token = 'shop:cursor+/=='
        async def lookup(query, country, lang, cursor=''):
            shop_calls.append(cursor)
            return dict(status='ok', cursor='' if cursor else token, items=[
                dict(title='Grill', store='Shop', in_stock=True, destination_country=country,
                     price_amount='22', currency='USD', image='https://shop.example/g.jpg',
                     url='https://shop.example/' + str(len(shop_calls)))])
        app = FastAPI()
        with patch.object(findzia_discover, 'EbayBrowse', return_value=ebay):
            findzia_discover.install(app, SimpleNamespace(path=self.path), {'kw':'KWD'},
                                     lambda x:x, SimpleNamespace(enabled=lambda:True, discover=lookup))
        with TestClient(app) as client:
            def get(number, cursor='', more=True):
                item = dict(product(), itemWebUrl=f'https://www.ebay.com/itm/{number}')
                data = dict(itemSummaries=[item, item, {}])
                if more:
                    data['next'] = 'https://untrusted.example/ignored'
                self.browse = httpx.Response(200, json=data)
                return client.get('/api/listings/discover', params=dict(
                    country='KW', q='grill', cursor=cursor)).json()
            first = get(1)
            second = get(2, first['cursor'])
            last = get(3, second['cursor'], more=False)
            self.assertEqual(shop_calls, ['', token])
            self.assertEqual([[r['merchant'] for r in p['items']] for p in (first,second,last)],
                             [['Shop','eBay'],['Shop','eBay'],['eBay']])
            self.assertEqual(len({r['url'] for p in (first,second,last) for r in p['items']}),5)
            self.assertNotIn('cursor',last)
            requests = [r.url.params for r in self.requests if r.method=='GET']
            domestic=[p for p in requests if 'itemLocationCountry:KW' in p['filter']]
            self.assertEqual([p['offset'] for p in domestic], ['0'])
            requests=[p for p in requests if p not in domestic]
            self.assertEqual([p['offset'] for p in requests], ['0','24','48'])
            for p in requests:
                self.assertEqual(p['limit'], '24')
                self.assertEqual(p['q'], 'grill')
                self.assertIn('deliveryCountry:KW', p['filter'])

    def test_failed_page_keeps_position_then_returns_to_shopify_only(self):
        calls = []
        async def lookup(query, country, lang, cursor=''):
            calls.append(cursor)
            return dict(status='ok', cursor={'':'s2','s2':'s3','s3':'s4','s4':''}[cursor],
                        items=[dict(title='Grill', store='Shop', in_stock=True, destination_country=country,
                                    price_amount='22', currency='USD', image='https://shop.example/g.jpg',
                                    url='https://shop.example/' + str(len(calls)))])
        offsets = []
        async def search(query, market, offset):
            offsets.append(offset)
            if len(offsets)==2:
                return None
            return EbayPage(ebay_items({'itemSummaries':[product()]}), 24 if not offset else None)
        ebay=self.ebay()
        ebay.search=search
        app=FastAPI()
        with patch.object(findzia_discover,'EbayBrowse',return_value=ebay):
            findzia_discover.install(app,SimpleNamespace(path=self.path),{'us':'USD'},lambda x:x,
                                     SimpleNamespace(enabled=lambda:True, discover=lookup))
        with TestClient(app) as client:
            cursor=''
            for count in (2,1,2,1):
                page=client.get('/api/listings/discover', params=dict(country='US',q='grill',cursor=cursor)).json()
                self.assertEqual(len(page['items']),count)
                cursor=page.get('cursor','')
            self.assertFalse(cursor)
            self.assertEqual(offsets,[0,24,24])
            self.assertEqual(calls,['','s2','s3','s4'])

    def test_cursor_validation(self):
        token='a:'+'b'*2046
        self.assertEqual(findzia_discover.split_cursor(findzia_discover.join_cursor(token,48)),(token,48))
        for bad in ('~fz1:','~fz1:0:','~fz1:1:','~fz1:10008:', '~fz1:-24:', '~fz1:24', 'x'*2049):
            with self.assertRaises(findzia_discover.HTTPException):
                findzia_discover.split_cursor(bad)

    def test_ebay_shares_shopify_availability_but_not_its_cache(self):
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
                                     ['Shop','eBay'] if enabled_shop else [])
            self.assertEqual(len(calls), int(enabled_shop))
            self.assertEqual(len([r for r in self.requests if r.method=='GET']), 4 if enabled_shop else 0)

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
