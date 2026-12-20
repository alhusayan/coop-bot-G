import asyncio
from email.utils import formatdate
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import httpx

from experiment.findzia_shopify_catalog import retry_seconds
from findzia_one_catalog import OneCatalog
from findzia_discover import MarketPages

TOPIC = 'outdoors.bbq.grills'


def item(name):
    return dict(title=name, store='Store', url='https://store.example/x?shclid=123',
                image='https://store.example/img', price_amount=17.9, currency='KWD',
                in_stock=True, destination_country='KW', market_scope='unknown')


class Recovery(unittest.IsolatedAsyncioTestCase):
    def test_wait(self):
        self.assertEqual(retry_seconds('7', 1), 7)
        self.assertEqual(retry_seconds('120', 1), 120)
        with patch('time.time', return_value=1000):
            self.assertEqual(retry_seconds(formatdate(1012, usegmt=True), 1), 12)
        self.assertEqual([retry_seconds(None, n) for n in (1, 2, 3, 40)], [2, 4, 8, 60])
        self.assertEqual(retry_seconds('bad', 2), 4)

    async def test_429_is_respected_then_recovers(self):
        calls = []
        def handle(request):
            self.assertEqual(request.url.host, 'catalog.shopify.com')
            calls.append(request)
            if len(calls) == 1:
                return httpx.Response(429, headers={'Retry-After':'4'})
            return httpx.Response(200, json={'result':{'structuredContent':{'products':[]}}})
        provider = OneCatalog(['kw'], lambda row: '', transport=httpx.MockTransport(handle))
        self.assertEqual((await provider.discover('grill','KW','ar'))['status'], 'rate_limited')
        self.assertTrue(3 < provider.retry_after - time.monotonic() <= 4)
        self.assertEqual((await provider.discover('grill','KW','ar'))['status'], 'busy')
        self.assertEqual(len(calls), 1)
        provider.retry_after = 0
        self.assertEqual((await provider.discover('grill','KW','ar'))['status'], 'ok')
        self.assertEqual(provider.throttles, 0)

    async def asyncSetUp(self):
        self.calls = []
        self.busy = False
        async def lookup(query, market, lang, **kwargs):
            self.calls.append((query, market, lang, kwargs))
            await asyncio.sleep(.01)
            if self.busy:
                return dict(status='busy', items=[])
            return dict(status='ok', items=[item('Foldable grill'), item('Fixed grill')])
        self.pages = MarketPages(SimpleNamespace(discover=lookup))

    async def get(self, market='KW', lang='ar', filters='', typed='', cursor=''):
        return await self.pages.get('grill '+typed, market, lang, TOPIC, filters, typed, cursor)

    async def test_duplicates_share_one_call_and_preserve_attribution(self):
        results = await asyncio.gather(*(self.get() for _ in range(30)))
        self.assertEqual(len(self.calls), 1)
        self.assertTrue(all(len(r['items']) == 2 for r in results))
        self.assertEqual((await self.get())['items'][0]['url'], 'https://store.example/x?shclid=123')
        self.assertEqual(len(self.calls), 1)

    async def test_recovery_respects_filters_country_and_language(self):
        await self.get()
        self.busy = True
        key = 'outdoor:foldable'
        page = await self.get(filters=key)
        self.assertEqual([r['title'] for r in page['items']], ['Foldable grill'])
        self.assertEqual(page['items'][0]['scope'], 'unknown')
        self.assertFalse((await self.get('SA', filters=key))['items'])
        self.assertFalse((await self.get(lang='en', filters=key))['items'])
        self.assertFalse((await self.get(filters=key, typed='other'))['items'])
        self.assertFalse((await self.get(cursor='next'))['items'])

    async def test_no_text_cache_no_failed_cache_and_expiry(self):
        await self.get(typed='query')
        await self.get(typed='query')
        self.assertFalse(self.pages.pages)
        self.busy = True
        await self.get()
        self.assertFalse(self.pages.pages)
        self.busy = False
        self.pages.lifetime = 0
        await self.get()
        await self.get()
        self.assertEqual(len(self.calls), 5)

    async def test_cancelled_waiter_cannot_cancel_other_shoppers(self):
        first = asyncio.create_task(self.get())
        second = asyncio.create_task(self.get())
        await asyncio.sleep(0)
        first.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await first
        self.assertEqual(len((await second)['items']), 2)
        self.assertEqual(len(self.calls), 1)
        self.assertFalse(self.pages.pending)


class BrowseOnly(unittest.TestCase):
    def test_market_cards_do_not_enqueue_paid_translation(self):
        from contextlib import closing
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from findzia_listings import Listings
        from tests.test_marketplace_listings import local, product, yes, TestSender, PhoneChecks
        with TemporaryDirectory() as folder:
            store = Listings(str(Path(folder) / 'ads.db'))
            store.initialize()
            sender = TestSender()
            checks = PhoneChecks(store.connect, sender, b'test-only')
            ad = local(product())
            receipt = checks.request('test', ad['phone'], 'ar')
            checks.confirm('test', ad['phone'], receipt['challenge'], sender.calls[-1][1])
            key = store.submit('test', ad)['id']
            store.review_one(yes)
            with closing(store.connect()) as db, db:
                copies = db.execute('SELECT count(*) FROM listing_copy').fetchone()[0]
            self.assertFalse(store.localized([{'id':key,'title':'chair'}], 'fr', cards=True))
            with closing(store.connect()) as db:
                self.assertEqual(copies, db.execute('SELECT count(*) FROM listing_copy').fetchone()[0])
