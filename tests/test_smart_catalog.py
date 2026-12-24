import asyncio
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from fastapi import FastAPI
from findzia_discover import install
from findzia_market_providers import EbayPage
from findzia_market_partners import Page
import findzia_listing_search as search


def offer(name, title='Vintage leather backpack', **extra):
    return dict(merchant=name, title=title, currency='USD', price='54.99',
                url=f'https://{name}.example/item/1', image=f'https://{name}.example/image.jpg',
                scope='unknown', **extra)


class Catalog(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder=TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store=SimpleNamespace(path=Path(folder.name)/'test.db', ready=True)
        self.shop=AsyncMock(return_value=dict(status='ok',items=[
            dict(offer('Shop'), store='Shop', in_stock=True, destination_country='KW', price_amount=55),
            dict(offer('Other','Red high heels'), store='Other', in_stock=True, destination_country='KW', price_amount=25)]))
        self.ebay=AsyncMock(return_value=EbayPage([offer('eBay')]))
        self.ali=AsyncMock(return_value=Page([offer('AliExpress',partner_id='AliExpress:1')]))
        providers=[SimpleNamespace(sites=set()) for _ in range(4)]
        providers[1]=SimpleNamespace(sites={'KW'},page=self.ali)
        with patch('findzia_discover.providers',return_value=providers), patch('findzia_discover.EbayBrowse',
             return_value=SimpleNamespace(auth=SimpleNamespace(enabled=True),search=self.ebay)):
            install(FastAPI(),self.store,{'kw':'KWD'},lambda x:x,
                    SimpleNamespace(enabled=lambda:True,discover=self.shop,signer=lambda x:'signed'))
        no_ads=patch.object(search,'_cards',return_value=[])
        self.ads=no_ads.start()
        self.addCleanup(no_ads.stop)

    async def events(self, *events, image=''):
        async def source():
            for row in events:
                yield search.line(row)
        return [json.loads(chunk) async for chunk in search.supplement(
            source(),self.store,'vintage leather backpack','kw','en',image)]

    async def test_stream_order_and_no_duplicate_charges(self):
        self.ads.return_value=[dict(url='https://findzia.com/listing?id=1',source='findzia_listing')]
        local=dict(url='https://kw.example/item',market='local')
        events=await self.events(dict(event='result',item=local),dict(event='done',count=1,results=[local]))
        self.assertEqual(sum(e['event']=='done' for e in events),1)
        last=events[-1]
        self.assertEqual(last['count'],5)
        self.assertEqual([r.get('source') for r in last['results']],
                         ['findzia_listing',None,'shopify_catalog','ebay','aliexpress'])
        self.assertEqual([e['item']['source'] for e in events if e.get('market')=='global'],
                         ['shopify_catalog','ebay','aliexpress'])
        self.assertIn('Affiliate link',last['results'][-1]['store'])
        for row in last['results'][-3:]:
            self.assertEqual(row['market_scope'],'global')
            self.assertNotIn('country',row)
            self.assertEqual(row['evaluation_token'],'signed')
        for api in [self.shop,self.ebay,self.ali]:
            api.assert_awaited_once()

    async def test_shopify_failure_and_independent_ali(self):
        self.shop.side_effect=TimeoutError()
        result=await self.events(dict(event='done',count=0,results=[]))
        self.assertEqual([r['source'] for r in result[-1]['results']],['aliexpress'])

    async def test_failed_ebay_does_not_drop_shopify(self):
        self.ebay.side_effect=TimeoutError()
        events=await self.events(dict(event='done',count=0))
        self.assertEqual([e['item']['source'] for e in events[:-1]],['shopify_catalog','aliexpress'])

    async def test_no_extra_after_choices_or_for_photo(self):
        result=await self.events(dict(event='recommendations'),dict(event='done',count=0))
        self.assertEqual(len(result),2)
        result=await self.events(dict(event='done',count=0),image='image')
        self.assertEqual(len(result),1)
        self.shop.assert_not_awaited()

    async def test_primary_deduplication_and_private_queries(self):
        existing=dict(url=offer('Shop')['url'])
        out=await search.add_results(self.store,dict(results=[existing],local_results=[],count=1),
                                     'vintage leather backpack','KW','en')
        self.assertEqual(len(out['results']),3)
        self.assertEqual(out['local_results'],[])
        for q in ['name@example.com','https://example.com','123456789123']:
            self.assertEqual(await self.store.smart_offers(q,'kw','en'),[])
        self.shop.assert_awaited_once()

    async def test_timeout_and_cancellation_preserve_local_search(self):
        self.store.smart_offers=AsyncMock(side_effect=TimeoutError())
        primary=dict(event='done',results=[dict(url='https://other.example')],count=1)
        self.assertEqual(await self.events(primary),[primary])
        cancelled=asyncio.Event()
        async def slow(*args):
            try:
                await asyncio.Event().wait()
            finally:
                cancelled.set()
        self.store.smart_offers=slow
        async def primary_stream():
            await asyncio.sleep(0)
            yield search.line(dict(event='status'))
        stream=search.supplement(primary_stream(),self.store,'backpack','kw','en','')
        await anext(stream)
        await stream.aclose()
        self.assertTrue(cancelled.is_set())
