import os
import time
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from fastapi import FastAPI
from fastapi.testclient import TestClient

from findzia_discover import install, market_positions, offers
from findzia_market_partners import etsy_search
from findzia_merchant_catalog import replace_feed
from findzia_listing_search import international


class EtsyTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.db = root / 'findzia-merchant-catalog.sqlite3'
        self.store = SimpleNamespace(path=root/'store.db', ready=True)
        self.csv = root/'feed.csv'
        self.now = int(time.time())
        self.csv.write_text('listing_id,title,listing_url,image_url,price,currency,availability,ship_to_country\n'
            + ''.join(f'{i},Handmade mug,https://www.etsy.com/listing/{i}/cup?ref=abc,https://img.example/cup,10.50,USD,in_stock,KW\n'
                      for i in range(1,14))
            + '14,Mug,https://www.etsy.com.evil.example/listing/14,https://img.example/cup,11,USD,in_stock,KW\n'
            + '15,Mug,https://etsy.com/listing/15,https://img.example/cup,10,USD,in_stock,US\n'
            + '16,Mug,https://etsy.com/listing/16,https://img.example/cup,10,USD,sold,KW\n'
            + '17,Mug,https://etsy.com/listing/17,https://img.example/cup,0,USD,in_stock,KW\n'
            + '18,Mug,https://etsy.com/listing/19,https://img.example/cup,10,USD,in_stock,KW\n')
        self.params = dict(source='etsy', market='KW', authorized=True, ttl_hours=2, snapshot_at=self.now)

    def test_search_handoff_privacy(self):
        for query in ('user@mail.test','https://example.com','00965 1234 5678','', 'www.foo.com'):
            self.assertIsNone(etsy_search(query,'KW'))
        link = urlsplit(etsy_search('هدية & mug #1','KW')['url'])
        self.assertEqual((link.netloc,link.path),('www.etsy.com','/search'))
        self.assertEqual(parse_qs(link.query),{'q':['هدية & mug #1']})
        self.assertEqual(market_positions('~fz2:0,2,0,1:')[2],[0,2,0,1,0])

    async def test_scope_expiry_and_opt_in(self):
        for bad in [dict(authorized=False),dict(ttl_hours=7),dict(snapshot_at=None),dict(snapshot_at=self.now-8000)]:
            with self.assertRaises(ValueError):
                replace_feed(self.db,self.csv,**{**self.params,**bad})
        self.assertEqual(replace_feed(self.db,self.csv,**self.params),13)
        self.assertFalse(offers(self.db,'KW','mug'))
        for enabled in (False,True):
            env = {'FINDZIA_MARKET_ETSY_ENABLED':'1','FINDZIA_MARKET_ETSY_MARKETS':'KW'} if enabled else {}
            with patch.dict(os.environ,env,clear=True):
                app=FastAPI()
                install(app,self.store,{'kw':'KWD','us':'USD'},lambda x:x,None)
                with TestClient(app) as client:
                    def get(country='KW',query='handmade mug',cursor=''):
                        return client.get('/api/listings/discover',params=dict(country=country,q=query,cursor=cursor)).json()
                    self.assertNotIn('etsy_search',get(query=''))
                    empty=get('US')
                    self.assertNotIn('cursor',empty)
                    self.assertFalse(empty['items'])
                    self.assertIn('etsy_search',empty)
                    first=get()
                    if not enabled:
                        self.assertFalse(first['items'])
                        self.assertIn('etsy_search',first)
                        continue
                    self.assertNotIn('etsy_search',first)
                    self.assertEqual(len(first['items']),12)
                    last=get(cursor=first['cursor'])
                    self.assertNotIn('etsy_search',last)
                    self.assertNotIn('cursor',last)
                    rows=first['items']+last['items']
                    self.assertEqual({r['url'] for r in rows},{f'https://www.etsy.com/listing/{i}' for i in range(1,14)})
                    self.assertTrue(all(r['merchant']=='Etsy' and r['scope']=='global' and 'partner_id' not in r for r in rows))
                    cards=await international(self.store,'handmade mug','kw','en')
                    self.assertEqual(len(cards),10)
                    self.assertEqual((cards[0]['source'],cards[0]['store'],cards[0]['price']),('etsy','Etsy','10.50 USD'))
