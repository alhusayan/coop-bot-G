import asyncio
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
import httpx

import findzia_discover as discover
from findzia_market_partners import Amazon, AliExpress, Live, Page, Feed, providers, AMAZON, amazon_search
from findzia_market_providers import EbayPage
from findzia_merchant_catalog import MARKETS, replace_feed


def config(source, **values):
    return {'FINDZIA_MARKET_'+source+'_'+k:v for k,v in
            dict({'MARKETS':'*','ENABLED':'1'}, **values).items()}


def amazon(**values):
    return config('AMAZON', CLIENT_ID='example', CLIENT_SECRET='mock-secret', VERSION='3.1',
                  TAG_US='example-20', **values)


class PartnerTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.db = self.root/'catalog.sqlite3'

    async def test_defaults_no_keys_no_network(self):
        with patch.dict(os.environ, {}, clear=True):
            for p in providers(self.db):
                self.assertFalse(p.sites)
                self.assertFalse((await p.page('shoes','KW','ar',1)).items)
        with patch.dict(os.environ,amazon(),clear=True):
            self.assertFalse(Amazon().sites)
        self.assertEqual(set(MARKETS)-set(AMAZON),{'KW','BH','QA','OM','KR'})

    async def test_export_and_new_used_prices_with_pagination(self):
        requests=[]
        def handle(request):
            body=json.loads(request.content)
            requests.append(body)
            if request.url.host=='api.amazon.com':
                self.assertEqual(body['scope'],'creatorsapi::default')
                return httpx.Response(200,json={'access_token':'mock-token','expires_in':3600})
            self.assertEqual(str(request.url),'https://creatorsapi.amazon/catalog/v1/searchItems')
            self.assertEqual(request.headers['x-marketplace'],'www.amazon.com')
            self.assertEqual(request.headers['authorization'],'Bearer mock-token')
            self.assertNotIn('mock-secret',str(body))
            listing=lambda kind,price:dict(condition=dict(value=kind),availability=dict(type='IN_STOCK'),
                                          price=dict(money=dict(amount=price,currency='USD')))
            item=dict(asin='B012345678',detailPageURL='https://www.amazon.com/dp/B012345678?tag=example-20',
                      images=dict(primary=dict(large=dict(url='https://m.media-amazon.com/images/sample.jpg'))),
                      itemInfo=dict(title=dict(displayValue='Shoes')),
                      offersV2=dict(listings=[listing('New',29),listing('Used',12),listing('New',25)]))
            wrong=dict(item,detailPageURL='https://www.amazon.com.invalid/dp/B012345678')
            return httpx.Response(200,json=dict(searchResult=dict(totalResultCount=19,items=[item,wrong,{}])))
        with patch.dict(os.environ,amazon(AGGREGATION_APPROVED='1',EXPORT_KW='US'),clear=True):
            p=Live(Amazon(),httpx.MockTransport(handle))
            self.assertEqual(set(p.sites),{'US','KW'})
            first=await p.page('shoes','KW','ar',1)
            self.assertTrue(first.more)
            self.assertEqual(len(first.items),1)
            self.assertEqual([first.items[0][k] for k in ['price','used_price','export_market']],['25','12','US'])
            self.assertEqual(requests[1]['deliveryFlags'],['AmazonGlobal'])
            p.after=0
            self.assertFalse((await p.page('shoes','US','en',2)).more)
            self.assertNotIn('deliveryFlags',requests[2])
            self.assertEqual(requests[2]['itemPage'],2)
            self.assertEqual(len(requests),3)

    def test_search_handoff_for_all_findzia_markets(self):
        query = 'كرسي بحر & C++ #1'
        with patch.dict(os.environ, {}, clear=True):
            for market in MARKETS:
                link = amazon_search(query, market)
                url = urlsplit(link['url'])
                self.assertEqual(url.scheme, 'https')
                self.assertEqual(url.netloc, 'www.amazon.' + AMAZON.get(market, 'com'))
                self.assertEqual(url.path, '/s')
                self.assertEqual(parse_qs(url.query), {'k': [query]})
                self.assertEqual(link['international'], market not in AMAZON)
            for invalid in (' ', 'user@example.com', 'https://example.com', 'x\n'):
                self.assertIsNone(amazon_search(invalid, 'KW'))
            self.assertIsNone(amazon_search(query, 'unknown'))
            os.environ['FINDZIA_MARKET_AMAZON_SEARCH_LINKS'] = '0'
            self.assertIsNone(amazon_search(query, 'US'))

    def test_search_link_is_separate_from_offers_and_pagination(self):
        app = FastAPI()
        with patch.dict(os.environ, {}, clear=True):
            discover.install(app, SimpleNamespace(path=self.db), {'kw':'KWD'}, lambda x:x, None)
            with TestClient(app) as client:
                def get(**params):
                    return client.get('/api/listings/discover', params=dict(country='KW', **params)).json()
                self.assertNotIn('amazon_search', get())
                self.assertNotIn('amazon_search', get(q='chair', cursor='next'))
                data = get(q='beach chair')
                self.assertEqual(data['items'], [])
                self.assertNotIn('cursor', data)
                self.assertEqual(data['amazon_search']['url'], 'https://www.amazon.com/s?k=beach+chair')
                category = get(topic='outdoors.bbq.grills')['amazon_search']
                self.assertEqual(parse_qs(urlsplit(category['url']).query)['k'],
                                 [discover.TOPICS['outdoors.bbq.grills']])

    async def test_native_languages_and_market_tags(self):
        cases = [('AE','ar','ar_AE'), ('SA','ar','ar_AE'), ('EG','ar','ar_AE'),
                 ('CA','fr','fr_CA'), ('JP','zh','zh_CN'), ('US','ar',None)]
        async def capture(client, url, **kwargs):
            if url.endswith('/token'):
                return {'access_token':'test', 'expires_in':3600}
            body = kwargs['json']
            self.assertEqual(body['marketplace'], 'www.amazon.' + AMAZON[market])
            self.assertEqual(body['partnerTag'], api.tags[market])
            self.assertEqual(body.get('languagesOfPreference'), [expected] if expected else None)
            return {'searchResult':{'items':[]}}
        env = amazon(AGGREGATION_APPROVED='1', TAG_AE='ae', TAG_SA='sa', TAG_EG='eg', TAG_CA='ca', TAG_JP='jp')
        with patch.dict(os.environ, env, clear=True), patch('findzia_market_partners.post', capture):
            api = Amazon()
            for market, lang, expected in cases:
                await api.fetch(None, 'chair', market, lang, 1)

    async def test_ali_stream_and_browser_do_not_share_promotion_links(self):
        from fastapi.responses import StreamingResponse
        store = SimpleNamespace(path=self.db)
        app = FastAPI()
        env = config('ALIEXPRESS', APP_KEY='test', APP_SECRET='test',
                     TRACKING_ID='web', TRACKING_ID_IOS='native')
        calls = []
        gate = asyncio.Event()

        async def fake(client, url, **kwargs):
            params = kwargs['data']
            calls.append((params['tracking_id'], params['sign']))
            if len(calls) == 2:
                gate.set()
            await asyncio.wait_for(gate.wait(), 1)
            product = dict(product_id='123', product_title='Running shoes',
                           promotion_link='https://s.click.aliexpress.com/e/' + params['tracking_id'],
                           product_main_image_url='https://ae01.alicdn.com/shoes.jpg',
                           target_sale_price='12.34', target_sale_price_currency='USD')
            result = dict(products=dict(product=[product]))
            return dict(aliexpress_affiliate_product_query_response=dict(
                resp_result=dict(resp_code=200, result=result)))

        @app.get('/stream')
        async def stream():
            async def lines():
                rows = await asyncio.create_task(store.smart_offers('shoes', 'KW', 'en'))
                yield json.dumps(rows)
            return StreamingResponse(lines())

        with patch.dict(os.environ, env, clear=True), patch('findzia_market_partners.post', fake):
            discover.install(app, store, {'kw':'KWD'}, lambda x:x, None)
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                         base_url='https://api.example') as client:
                browser, native = await asyncio.gather(
                    client.get('/api/listings/discover?country=KW&q=shoes&tracking_id=ignored',
                               headers={'User-Agent':'Mozilla/5.0 (iPhone) Mobile Safari/604.1'}),
                    client.get('/stream', headers={'User-Agent':'Findzia/47 CFNetwork/3860.700.1 Darwin/25.6.0'}))
        self.assertEqual(browser.json()['items'][0]['url'], 'https://s.click.aliexpress.com/e/web')
        self.assertEqual(native.json()[0]['url'], 'https://s.click.aliexpress.com/e/native')
        self.assertCountEqual([c[0] for c in calls], ['native', 'web'])
        self.assertNotEqual(calls[0][1], calls[1][1])

    async def test_ali_shipping_destination_is_not_origin(self):
        env = config('ALIEXPRESS',APP_KEY='test',APP_SECRET='test',TRACKING_ID='test')
        async def fake(client,url,**kwargs):
            country = kwargs['data']['ship_to_country']
            items = [dict(product_id=i, product_title='Fast local delivery', delivery_days=1,
                          ship_to_country=country, ship_from_country=origin,
                          product_main_image_url='https://ae01.alicdn.com/shoes.jpg',
                          promotion_link='https://s.click.aliexpress.com/e/'+str(i),
                          target_sale_price='12', target_sale_price_currency='USD')
                     for i,origin in enumerate((None,'CN',country),1)]
            return dict(aliexpress_affiliate_product_query_response=dict(
                resp_result=dict(resp_code=200,result=dict(products=items))))
        with patch.dict(os.environ,env,clear=True), patch('findzia_market_partners.post',fake):
            for country in ('KW','SA'):
                page = await AliExpress().fetch(None, 'shoes', country, 'en', 1)
                self.assertEqual([r.get('local_basis') for r in page.items],
                                 [None,None,'aliexpress_ship_from'])

    async def test_ali_destination_and_limits(self):
        requests=[]
        def handle(request):
            requests.append(request)
            self.assertEqual(str(request.url),'https://api-sg.aliexpress.com/sync')
            body=parse_qs(request.content.decode())
            self.assertNotIn('mock-secret',str(body))
            self.assertEqual(body['ship_to_country'],['KW'])
            self.assertEqual(body['target_language'],['AR'])
            self.assertEqual(body['target_currency'],['USD'])
            self.assertEqual(body['page_no'],['2'])
            self.assertRegex(body['sign'][0],r'^[A-F0-9]{64}$')
            if len(requests)>1:
                return httpx.Response(429,headers={'Retry-After':'90'})
            item=dict(product_id='123',product_title='Shoes',product_main_image_url='https://ae01.alicdn.com/image',
                      target_sale_price='52.12',target_sale_price_currency='USD',
                      promotion_link='https://s.click.aliexpress.com/e/sample')
            result=dict(current_page_no=2,total_page_no=3,products=dict(product=[item,{},dict(item,
                        promotion_link='https://aliexpress.com.invalid/')]))
            return httpx.Response(200,json=dict(aliexpress_affiliate_product_query_response=dict(
                resp_result=dict(resp_code=200,result=result))))
        with patch.dict(os.environ,config('ALIEXPRESS',APP_KEY='example',APP_SECRET='mock-secret',TRACKING_ID='test'),clear=True):
            p=Live(AliExpress(),httpx.MockTransport(handle))
            self.assertEqual(p.sites,set(MARKETS))
            self.assertFalse((await p.page('name@example.com','KW','ar',1)).items)
            a,b=await asyncio.gather(*(p.page('shoes','KW','ar',2) for _ in range(2)))
            self.assertEqual(a,b)
            self.assertTrue(a.more)
            self.assertEqual(len(a.items),1)
            self.assertEqual(len(requests),1)
            p.after=0
            self.assertIsNone(await p.page('shoes','KW','ar',2))
            self.assertIsNone(await p.page('shoes','KW','ar',2))
            self.assertEqual(len(requests),2)

    async def test_ali_smart_matches_before_arabic_display_translation(self):
        env = config('ALIEXPRESS',APP_KEY='test',APP_SECRET='test',TRACKING_ID='sample')
        async def fake(client, url, **kwargs):
            data = kwargs['data']
            self.assertEqual(data['keywords'], 'beach chair')
            self.assertEqual(data['ship_to_country'], 'KW')
            title = 'Folding beach chair' if data['target_language'] == 'EN' else 'كرسي شاطئ قابل للطي'
            item = dict(product_id=123, product_title=title,
                        product_main_image_url='https://ae01.alicdn.com/test.jpg',
                        promotion_link='https://s.click.aliexpress.com/e/sample',
                        target_sale_price='14', target_sale_price_currency='USD')
            result = dict(products=dict(product=[item]))
            return dict(aliexpress_affiliate_product_query_response=dict(resp_result=dict(resp_code=200,result=result)))
        store = SimpleNamespace(path=self.db)
        with patch.dict(os.environ,env,clear=True), patch('findzia_market_partners.post',fake):
            translator = discover.install(FastAPI(),store,{'kw':'KWD'},lambda x:x,None)
            with patch.object(translator, 'titles') as titles:
                rows = await store.smart_offers('كرسي بحر', 'KW', 'ar-KW')
                self.assertEqual([row['source'] for row in rows], ['aliexpress'])
                titles.assert_awaited_once_with(rows, 'ar')

    async def test_feeds_by_market_isolation_and_expiry(self):
        for source in ('temu','shein'):
            filename=self.root/(source+'.csv')
            filename.write_text('id,title,link,image_link,price,currency,availability,ship_to_country\n'+
                ''.join(f'{i},Shoes,https://www.{source}.com/{i},https://img.example/img,9.10,USD,in_stock,KW\n' for i in range(14))+
                '16,Shoes,https://www.temu.com/x,https://img.example/img,11,USD,in_stock,US\n')
            self.assertEqual(replace_feed(self.db,filename,source=source,market='KW',merchant=source,
                                         ttl_hours=1,authorized=True),14)
            with patch.dict(os.environ,config(source.upper(),MARKETS='KW'),clear=True):
                p=Feed(self.db,source)
                first=await p.page('shoes','KW','en',1)
                last=await p.page('shoes','KW','en',2)
                self.assertTrue(first.more)
                self.assertFalse(last.more)
                self.assertEqual(len({i['url'] for i in first.items+last.items}),14)
                self.assertFalse((await p.page('shoes','US','en',1)).items)
                with patch('findzia_merchant_catalog.time.time',return_value=4000000000):
                    self.assertFalse((await p.page('shoes','KW','en',1)).items)
        self.assertFalse(discover.offers(self.db,'KW','shoes'))
        self.assertFalse(discover.offers(self.db,'KW',''))

    def test_seven_sources_progress_without_replay(self):
        def row(source,n):
            return dict(title='Shoes',merchant=source,price='10',currency='USD',image='https://img.example/a',
                        url=f'https://{source}.example/{n}',scope='global')
        class Source:
            sites={'US'}
            def __init__(self,name):
                self.name=name
                self.calls=[]
            async def page(self,q,market,lang,n):
                self.calls.append(n)
                if self.name=='temu' and len(self.calls)==2:
                    raise TimeoutError()
                return Page([row(self.name,n)],n<(1 if self.name=='amazon' else 2))
        partners=[Source(name) for name in discover.PARTNERS]
        calls=[]
        async def ebay(q, market, offset):
            calls.append(('ebay',offset))
            return EbayPage([row('ebay',offset)],24 if offset==0 else None)
        async def shop(q,market,lang,cursor=''):
            calls.append(('shop',cursor))
            return dict(status='ok',items=[dict(row('shop',cursor or 'one'),in_stock=True,
                store='shop',destination_country='US',price_amount='10')],cursor='a:b' if not cursor else '')
        app=FastAPI()
        with patch.object(discover,'providers',return_value=partners),patch.object(discover,'EbayBrowse',
            return_value=SimpleNamespace(auth=SimpleNamespace(enabled=True),search=ebay)):
            discover.install(app,SimpleNamespace(path=self.db),{'us':'USD'},lambda x:x,
                             SimpleNamespace(enabled=lambda:True,discover=shop))
        with TestClient(app) as client:
            cursor=''
            for want in [['shop','ebay','amazon','aliexpress','temu','shein','etsy'],
                         ['shop','ebay','aliexpress','shein','etsy'],['temu']]:
                data=client.get('/api/listings/discover',params=dict(country='US',q='shoes',cursor=cursor)).json()
                self.assertNotIn('amazon_search', data)
                self.assertEqual([i['merchant'] for i in data['items']],want)
                cursor=data.get('cursor','')
            self.assertFalse(cursor)
            self.assertEqual([p.calls for p in partners],[[1],[1,2],[1,2,2],[1,2],[1,2]])
            self.assertCountEqual(calls,[('ebay',0),('ebay',24),('shop',''),('shop','a:b')])

    def test_cursors(self):
        self.assertEqual(discover.market_positions('old:token'),('old:token',None,[0]*5))
        self.assertEqual(discover.market_positions('~fz1:24:'),('',24,[0]*5))
        for value in ['~fz2:11,1,2,3:', '~fz2:2,2,3:', '~fz2:2,1,0,2:~fz1:3:', '~fz2:2,3,4,-1:']:
            with self.assertRaises(HTTPException):
                discover.market_positions(value)

    async def test_aliexpress_export_is_opt_in_and_destination_scoped(self):
        filename = self.root/'ali.csv'
        header = ('product_id,product_title,promotion_link,product_main_image_url,'
                  'target_sale_price,target_sale_price_currency,availability,ship_to_country\n')
        def line(i, country='KW', host='s.click.aliexpress.com', code='USD'):
            return f'{i},Shoes,https://{host}/e/{i},https://ae01.alicdn.com/{i},10.50,{code},in_stock,{country}\n'
        filename.write_text(header + ''.join(line(i) for i in range(1,14))
                            + line(14,'US') + line(15,'') + line(16,host='www.awin1.com')
                            + line(17,code='USDxx') + line('invalid'))
        with self.assertRaises(ValueError):
            replace_feed(self.db,filename,source='aliexpress',market='KW',ttl_hours=1)
        self.assertEqual(replace_feed(self.db,filename,source='aliexpress',market='KW',
                                      authorized=True,ttl_hours=1),13)
        with patch.dict(os.environ,config('ALIEXPRESS',MARKETS='KW'),clear=True):
            self.assertFalse(providers(self.db)[1].sites)
            os.environ['FINDZIA_MARKET_ALIEXPRESS_MODE']='feed'
            p = providers(self.db)[1]
            first = await p.page('shoes','KW','en',1)
            last = await p.page('shoes','KW','en',2)
            self.assertTrue(first.more)
            self.assertFalse(last.more)
            self.assertEqual(len({i['partner_id'] for i in first.items+last.items}),13)
            self.assertEqual(first.items[0]['merchant'],'AliExpress')
            self.assertFalse((await p.page('shoes','US','en',1)).items)
            self.assertFalse(discover.offers(self.db,'KW','shoes'))
            self.assertFalse(discover.offers(self.db,'KW',''))
            with patch('findzia_merchant_catalog.time.time',return_value=4000000000):
                self.assertFalse((await p.page('shoes','KW','en',1)).items)

    def test_four_market_sources_in_kuwait(self):
        env = {**amazon(AGGREGATION_APPROVED='1',EXPORT_KW='US'),
               **config('ALIEXPRESS',APP_KEY='test',APP_SECRET='test',TRACKING_ID='sample')}
        amazon_url = 'https://www.amazon.com/dp/B012345678?tag=example-20'
        ali_url = 'https://s.click.aliexpress.com/e/sample'
        image = 'https://img.example/shoe.jpg'
        other = 'https://img.example/side.jpg'
        async def fake(client,url,**kwargs):
            if url.endswith('/token'):
                return dict(access_token='test',expires_in=3600)
            if url.endswith('/searchItems'):
                listing = dict(condition=dict(value='New'),availability=dict(type='IN_STOCK'),
                               price=dict(money=dict(amount=29,currency='USD')))
                item = dict(asin='B012345678',detailPageURL=amazon_url,
                            images=dict(primary=dict(large=dict(url=image)),variants=[dict(large=dict(url=other))]),
                            itemInfo=dict(title=dict(displayValue='Shoes')),
                            offersV2=dict(listings=[listing]))
                wrong = dict(item,asin='B012345679',detailPageURL='https://www.amazon.com/dp/B012345679?tag=other')
                hidden = dict(item,asin='B012345670',detailPageURL=amazon_url.replace('78?', '70?'),
                              offersV2=dict(listings=[dict(listing,violatesMAP=True)]))
                return dict(searchResult=dict(items=[wrong,hidden,item,dict(item,detailPageURL=amazon_url+'&ref=x')]))
            self.assertEqual(kwargs['data']['ship_to_country'],'KW')
            item = dict(product_id=123,product_title='Shoes',product_main_image_url=image,
                        product_small_image_urls=dict(string=[other]),promotion_link=ali_url,
                        target_sale_price_currency='KWD',sale_price='10.25',sale_price_currency='USD')
            result = dict(products=[item,dict(item,promotion_link=ali_url+'2')],total_record_count=21)
            return dict(aliexpress_affiliate_product_query_response=dict(resp_result=dict(resp_code=200,result=result)))
        def row(name):
            return dict(title='Shoes',merchant=name,price='10',currency='USD',image=image,
                        url=f'https://{name}.example/shoe',scope='global')
        async def ebay(q,market,offset,*,local_first=False):
            self.assertTrue(local_first)
            return EbayPage([row('ebay')])
        async def shop(q,market,lang,cursor=''):
            return dict(status='ok',items=[dict(row('shop'),store='shop',in_stock=True,
                                                destination_country='KW',price_amount='10')])
        app = FastAPI()
        with patch.dict(os.environ,env,clear=True), patch('findzia_market_partners.post',fake), \
             patch.object(discover,'EbayBrowse',return_value=SimpleNamespace(
                 auth=SimpleNamespace(enabled=True),search=ebay)):
            discover.install(app,SimpleNamespace(path=self.db),{'kw':'KWD'},lambda x:x,
                             SimpleNamespace(enabled=lambda:True,discover=shop))
            with TestClient(app) as client:
                data = client.get('/api/listings/discover',params=dict(country='KW',q='shoes')).json()
        self.assertNotIn('amazon_search',data)
        self.assertEqual([i['merchant'] for i in data['items']],['shop','ebay','Amazon','AliExpress'])
        a,b = data['items'][2:]
        self.assertEqual((a['url'],b['url']),(amazon_url,ali_url))
        self.assertEqual((a['images'],b['images']),([image,other],[image,other]))
        self.assertEqual((b['price'],b['currency']),('10.25','USD'))
        self.assertEqual(discover.market_positions(data['cursor'])[2],[0,2,0,0,0])
