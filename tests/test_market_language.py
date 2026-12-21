import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from findzia_discover import install
from findzia_market_language import MarketLanguage, checked, locale


class MarketLanguageTests(unittest.IsolatedAsyncioTestCase):
    async def test_intent_and_fallback(self):
        language = MarketLanguage()
        language.key = 'test'
        language._generate = AsyncMock(return_value={'query':'Sony WH-1000XM5 headphones'})
        self.assertEqual(await language.interpret('كرسي بحر', 'KW', ''), 'beach chair')
        language._generate.assert_not_awaited()
        self.assertEqual(await language.interpret('casque Sony WH-1000XM5', 'FR', ''),
                         'Sony WH-1000XM5 headphones')
        language._generate.side_effect = asyncio.TimeoutError
        self.assertEqual(await language.interpret('赤い靴', 'JP', ''), '赤い靴')
        self.assertEqual(checked('iPhone ١٥', 'iPhone 16', 100), 'iPhone ١٥')
        self.assertEqual(checked('X200', 'Y200', 100), 'X200')
        self.assertEqual(checked('size ٤٠', 'taille 40', 100), 'taille 40')

    async def test_browser_target_and_partial_batch(self):
        language = MarketLanguage()
        language.key = 'test'
        language._generate = AsyncMock(return_value={'0':'Beach chair', '1':'Size 99', '9':'extra'})
        rows = [dict(title='كرسي بحر', price=9, currency='KWD', url='https://example.org/item'),
                dict(title='قياس 42'), dict(title='كرسي بحر')]
        await language.titles(rows, 'en-US')
        self.assertEqual(language._generate.await_args.args[1],
                         {'target':'en-us','titles':{'0':'كرسي بحر','1':'قياس 42'}})
        self.assertEqual(rows[0], dict(title='كرسي بحر', price=9, currency='KWD',
                                      url='https://example.org/item', display_title='Beach chair'))
        self.assertNotIn('display_title', rows[1])
        self.assertEqual(rows[2]['display_title'], 'Beach chair')
        self.assertEqual(locale('zh-Hant-TW'), 'zh-hant-tw')
        self.assertFalse(locale('ar; ignore this'))

    async def test_failed_batch_does_not_drop_other_titles(self):
        language = MarketLanguage()
        language.key = 'test'
        language._generate = AsyncMock(side_effect=[ValueError(), {'0':'كرسي 16'}])
        rows = [dict(title=f'chair {i}') for i in range(17)]
        await language.titles(rows, 'ar-KW')
        self.assertNotIn('display_title', rows[0])
        self.assertEqual(rows[16]['display_title'], 'كرسي 16')


class MarketFlowTests(unittest.TestCase):
    def test_request_bound_translation(self):
        with TemporaryDirectory() as tmp, patch('findzia_discover.providers', return_value=[]):
            app = FastAPI()
            language = install(app, SimpleNamespace(path=Path(tmp)/'ads.db'), {'kw':'KWD'}, lambda x:x, None)
            language.key = 'test'
            language._generate = AsyncMock(return_value={'0':'كرسي شاطئ'})
            row = dict(title='Beach chair', price=5, currency='KWD', merchant='Shop',
                       image='https://shop.example/image.jpg', url='https://shop.example/item')
            with TestClient(app) as client, patch('findzia_discover.offers', return_value=[row]):
                path = '/api/listings/discover'
                response = client.get(path+'/intent', params={'country':'KW','q':'كرسي البحر'})
                self.assertEqual(response.json(), {'query':'beach chair'})
                self.assertEqual(client.get(path+'/intent', params={'country':'KW','q':'a'*101}).status_code,422)
                params = dict(country='KW',q='beach chair',lang='en')
                result = client.get(path, params=dict(params,target='ar-KW')).json()['items'][0]
                self.assertEqual(result['display_title'], 'كرسي شاطئ')
                self.assertNotIn('display_title', row)
                self.assertNotIn('display_title', client.get(path, params=params).json()['items'][0])

    def test_local_alternate_respects_country_and_all_words(self):
        from findzia_listings import Listings
        from tests.test_marketplace_listings import local, product, yes, TestSender, PhoneChecks
        with TemporaryDirectory() as folder:
            db = Listings(str(Path(folder)/'ads.db'))
            db.initialize()
            sender = TestSender()
            checks = PhoneChecks(db.connect, sender, b'test-only')
            ad = local(product())
            receipt = checks.request('seller', ad['phone'], 'ar')
            checks.confirm('seller', ad['phone'], receipt['challenge'], sender.calls[-1][1])
            key = db.submit('seller', ad)['id']
            db.review_one(yes)
            def matches(country, alternate):
                return [row['id'] for row in db.browse(country, 'chaise', alternate=alternate)['items']]
            self.assertEqual(matches('kw', 'dining chair'), [key])
            self.assertEqual(matches('kw', 'beach chair'), [])
            self.assertEqual(matches('us', 'dining chair'), [])
