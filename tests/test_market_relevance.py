import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import findzia_discover as discover
from findzia_market_relevance import ali_keywords, ali_matches


def matches(query, *names, category='', language='en'):
    rows = [{'title': title} for title in names]
    return [r['title'] for r in ali_matches(rows, query, category, language)]


class AliRelevance(unittest.TestCase):
    def test_pool_linguistic_ambiguity(self):
        good = ['Round Solar Pool Cover 6ft', 'Waterproof Tarp For Above Ground Swimming Pools',
                'Fine Mesh Pool Leaf Net Cover', 'Winter Pool Covers with cable']
        bad = ['iPhone 18 Pro Max Swimming Pool Design Case Cover',
               'Swimming Pool Waterproof Cartoon Phone Pouch Diving Bag',
               'Pool Cue Joint Cover', 'Swimming pool main drain cover',
               'Pool filter pump lid cover', 'Pool cover repair patch kit',
               '24PCS Pool Cover Clips', 'Solar blanket reel kit for swimming pool covers',
               'Baby pool diaper cover', 'Pool cover up dress', 'Swimming pool float bean bag cover',
               'Swimming Pool Cover Straps', 'Pool table waterproof dust cover', 'Pool towels',
               '12 Pack Pool Cover Weights with Hooks, Tarp Weights for Swimming Pool',
               'Patio Chaise Lounge Chair Cover Pool Furniture Bed Protection',
               'Ground Cloth Cover Tarp for Above Ground Pools',
               'Pool Tarp Waterproof Floor Liner for Outdoor Swimming Pools',
               'Foldable Shade Cover Mesh Tarp For Greenhouse Yard Balcony Barn Swimming Pool']
        for q in ('pool covers','swimming pool cover','غطاء مسبح','أغطية مسابح'):
            self.assertCountEqual(matches(q, *bad, *good), good)
            self.assertEqual(ali_keywords(q),'swimming pool cover tarp')
        self.assertEqual(ali_keywords('pool covers Waterproof Blue'), 'swimming pool cover tarp Waterproof Blue')
        self.assertEqual(matches('pool covers', 'حافظة هاتف بنمط السباحة الصيفي لآيفون',
                                 'غطاء فتحة تصريف حوض السباحة','غطاء مسبح دائري',language='ar'),['غطاء مسبح دائري'])

    def test_accessories_still_searchable(self):
        for q,title in [('pool cover clips','Pool cover wind guard clamp clips'),
                        ('pool drain cover','Swimming pool main drain cover'),
                        ('pool cover repair','Pool cover repair patches'),
                        ('phone case','Swimming pool design case for iPhone'),
                        ('tennis racket bag','Tennis Racquet Bag'),
                        ('tent poles','Aluminum tent pole')]:
            self.assertEqual(ali_keywords(q),q)
            self.assertEqual(matches(q,title),[title])
        self.assertEqual(matches('iPhone 16 case', 'Cover for iPhone 15 17 Pro',
                                 'Case for iPhone16Pro', 'Cover for iPhone 15 16 17'),
                         ['Case for iPhone16Pro','Cover for iPhone 15 16 17'])
        self.assertEqual(matches('iphone case','Samsung Galaxy Case','Clear iPhone case'), ['Clear iPhone case'])

    def test_other_categories_and_attributes(self):
        self.assertEqual(matches('camping tent Foldable','Camping lantern','Tent repair kit',
                                 'LED lights for camping tents','Camping tent pole','Folding dome tents',
                                 category='camping tent'), ['Folding dome tents'])
        self.assertEqual(matches('tennis racket','Tennis Racket Bag','Padel racket','Tennis racquet'),
                         ['Tennis racquet'])
        self.assertEqual(matches('wireless headphones','wireless router','Bluetooth Earbuds'),['Bluetooth Earbuds'])
        self.assertEqual(matches('sofa covers blue','Blue phone cover','Blue pool cover','Stretch couch cover',
                                 category='sofa covers'),['Stretch couch cover'])
        self.assertEqual(matches('shoes black','White sneakers','Black trainers','Black bag'),['Black trainers','White sneakers'])
        self.assertEqual(matches('camping tent','Tente familiale',language='fr'),['Tente familiale'])

    def test_market_pages_filter_before_streaming_without_rewriting_other_sources(self):
        calls = []
        class Source:
            sites = {'KW','SA'}
            def __init__(self,name):
                self.name = name
            async def page(self,query,market,lang,n):
                calls.append((self.name,query,lang,n))
                names = ['Phone Case Pool Cover', 'Swimming Pool Solar Cover'] if self.name=='aliexpress' else ['Test']
                return SimpleNamespace(more=n==1,items=[dict(
                    title=name,price='4',currency='USD',merchant=self.name,
                    image='https://img.example/image.jpg',scope='global',
                    url=f'https://{self.name}.example/{n}/{i}') for i,name in enumerate(names)])
        app = FastAPI()
        providers=[Source(name) for name in discover.PARTNERS]
        with TemporaryDirectory() as folder, patch.dict(os.environ,{},clear=True), patch.object(
                discover,'providers',return_value=providers):
            discover.install(app,SimpleNamespace(path=Path(folder)/'market.db'),{'kw':'KWD','sa':'SAR'},lambda x:x,None)
            with TestClient(app) as client:
                for country in ('KW','SA'):
                    params=dict(country=country,topic='garden.pools-spas.pool-covers',
                                lang='ar',target='ar',stream_titles=1)
                    for page in (1,2):
                        response=client.get('/api/listings/discover',params=params)
                        data=json.loads(response.text.splitlines()[0][6:])
                        self.assertEqual([row['merchant'] for row in data['items']],list(discover.PARTNERS))
                        self.assertEqual(data['items'][1]['title'],'Swimming Pool Solar Cover')
                        self.assertEqual(('aliexpress','pool covers','en',page),calls[-4])
                        self.assertEqual(('amazon','pool covers','ar',page),calls[-5])
                        params['cursor']=data.get('cursor','')
                    self.assertFalse(params['cursor'])
