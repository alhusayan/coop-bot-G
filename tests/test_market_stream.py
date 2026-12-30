import asyncio
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from findzia_discover import OfferTitles, install


def event(line):
    assert line.startswith('data: ')
    return json.loads(line[6:])


class TitleEvents(unittest.IsolatedAsyncioTestCase):
    async def test_deliver_ordered_page_first_then_isolated_language_cache(self):
        async def translate(rows, target):
            self.assertEqual([item['title'] for item in rows], ['tent'])
            rows[0]['display_title'] = 'خيمة' if target == 'ar' else 'tente'

        translator = SimpleNamespace(titles=AsyncMock(side_effect=translate))
        offers = OfferTitles(translator)

        def page():
            return dict(items=[dict(title='tent'),dict(title='tent',source='etsy'),
                               dict(title='tent',partner_id='Amazon:42'),dict(title='tent')],cursor='next')

        stream = offers.stream(page(), 'ar')
        self.assertEqual(event(await anext(stream)), page())
        translator.titles.assert_not_awaited()
        self.assertEqual([event(x) async for x in stream], [{'titles':[[0,'خيمة'],[3,'خيمة']]}])
        again = [event(x) async for x in offers.stream(page(), 'ar')]
        self.assertEqual(len(again), 1)
        self.assertEqual([i.get('display_title') for i in again[0]['items']], ['خيمة',None,None,'خيمة'])
        translator.titles.assert_awaited_once()
        fr = [event(x) async for x in offers.stream(page(), 'fr')]
        self.assertEqual(fr[0], page())
        self.assertEqual(fr[1]['titles'][0], [0,'tente'])

    async def test_partial_updates_and_cancel_pending_work(self):
        stopped = asyncio.Event()
        started = asyncio.Event()

        async def translate(rows, target):
            if len(rows) == 1:
                await started.wait()
                rows[0]['display_title'] = 'خيمة'
                return
            started.set()
            try:
                await asyncio.Event().wait()
            finally:
                stopped.set()

        offers = OfferTitles(SimpleNamespace(titles=translate))
        stream = offers.stream({'items':[dict(title=str(i)) for i in range(11)]},'ar')
        await anext(stream)
        self.assertEqual(event(await asyncio.wait_for(anext(stream), 1)),{'titles':[[10,'خيمة']]})
        await stream.aclose()
        self.assertTrue(stopped.is_set())

    async def test_translation_outage_never_caches_failure(self):
        translator = SimpleNamespace(titles=AsyncMock(side_effect=TimeoutError))
        offers = OfferTitles(translator)
        page = dict(items=[dict(title='tent')], cursor='next')
        self.assertEqual([event(x) async for x in offers.stream(page,'ar')],[page])
        self.assertFalse(offers.cache)

    def test_web_opt_in_and_native_json(self):
        async def lookup(query,country,lang,**options):
            return dict(status='ok',cursor='next',items=[dict(title='Tent',store='Shop',
                in_stock=True,destination_country=country,price_amount='33',currency='USD',
                image='https://shop.example/t.jpg',url='https://shop.example/tent')])

        async def translate(rows,target):
            rows[0]['display_title'] = 'خيمة'

        with TemporaryDirectory() as directory, patch.dict(os.environ,{},clear=True):
            app = FastAPI()
            translator = install(app, SimpleNamespace(path=Path(directory)/'store.db'),
                                 {'us':'USD'}, lambda data:data, SimpleNamespace(enabled=lambda:True,discover=lookup))
            translator.titles = translate
            with TestClient(app) as client:
                path = '/api/listings/discover?country=US&q=tent&lang=ar&target=ar'
                response = client.get(path+'&stream_titles=1')
                self.assertTrue(response.headers['content-type'].startswith('text/event-stream'))
                first, patch_event = [event(x) for x in response.text.splitlines() if x]
                self.assertEqual(first['items'][0]['title'],'Tent')
                self.assertNotIn('display_title',first['items'][0])
                self.assertEqual(patch_event, {'titles':[[0,'خيمة']]})
                native = client.get(path).json()
                self.assertEqual(native['items'][0]['display_title'],'خيمة')
                self.assertEqual(first['cursor'],native['cursor'])
