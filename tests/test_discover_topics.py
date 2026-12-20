import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import findzia_discover as discover


class DiscoverTopicsTest(unittest.TestCase):
    def test_each_root_has_two_more_levels(self):
        tree = json.loads((Path(discover.__file__).parent / "frontend/source/discover-topics.json")
                          .read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(tree), 24)
        self.assertTrue(set(tree).issuperset({"audio", "watch", "perfume", "bag", "sofa", "shoes", "coffee", "lighting"}))

        def check(nodes, prefix="", depth=1):
            self.assertTrue(nodes)
            for key, item in nodes.items():
                self.assertRegex(key, "^[a-z0-9_-]+$")
                for field in ("ar", "en", "query"):
                    self.assertTrue(item[field].strip())
                topic = prefix + key
                self.assertEqual(discover.TOPICS[topic], item["query"])
                if depth < 3 or "children" in item:
                    check(item["children"], topic + ".", depth + 1)
        check(tree)

    def test_only_valid_paths_reach_catalog(self):
        calls = []

        async def lookup(query, country, lang):
            calls.append((query, country, lang))
            return {"items": []}

        catalog = SimpleNamespace(enabled=lambda: True, discover=lookup)
        app = FastAPI()
        with tempfile.TemporaryDirectory() as folder:
            with patch.dict(os.environ, FINDZIA_MERCHANT_CATALOG_DB=str(Path(folder) / "missing.db")):
                discover.install(app, SimpleNamespace(path=folder), {"kw": "KWD"}, lambda x: x, catalog)
            with TestClient(app) as client:
                def browse(topic):
                    return client.get("/api/listings/discover", params={"country": "kw", "lang": "ar", "topic": topic})

                for topic in ("bag", "bag.women.shoulder.leather", "shoes.sports.tennis.junior"):
                    self.assertEqual(browse(topic).status_code, 200)
                for topic in ("bag.men.shoulder.leather", "bag..women", "bag.travel.unknown", "custom query"):
                    self.assertEqual(browse(topic).status_code, 422)
        self.assertEqual(calls, [(q, "KW", "ar") for q in
                                 (discover.TOPICS["bag"], "women leather shoulder bags", "junior tennis shoes")])


    def test_every_leaf_reaches_seven_and_refinements_are_optional(self):
        def visit(items, path='', fields=None):
            for key, node in items.items():
                topic = path + key
                route = discover.OPTIONS['routes'].get(topic, fields)
                if node.get('children'):
                    visit(node['children'], topic+'.', route)
                    continue
                self.assertGreaterEqual(len(topic.split('.')) + len(set(route)), 7, topic)
                selected = []
                for field in route:
                    options = discover.OPTIONS['facets'][field]['values']
                    self.assertGreaterEqual(len(options), 2)
                    selected.append(field + ':' + next(iter(options)))
                query = discover.refine(topic, ','.join(selected))
                self.assertEqual(query, discover.refine(topic, ','.join(reversed(selected))))
                self.assertTrue(query.startswith(node['query'] + ' '))
        visit(discover.TREE)
        self.assertEqual(discover.refine('shoes.men.sneaker', 'size:eu-42'), 'men sneakers EU 42')
        self.assertEqual(discover.refine('shoes.men.sneaker',
                         'size:eu-42,shape:low-top,shoes:nike,shoeFabric:leather,color:white'),
                         'men sneakers Nike Low top White Leather EU 42')

    def test_discover_returns_more_and_rejects_bad_filters(self):
        calls = []

        async def lookup(query, country, lang):
            calls.append(query)
            return {'items': [dict(title='Shoe ' + str(i), store='Example', in_stock=True,
                                   destination_country=country, url='https://example.org/'+str(i),
                                   image='https://example.org/shoe.png', price_amount=10,
                                   currency='KWD', market_scope='unknown') for i in range(30)]}
        with tempfile.TemporaryDirectory() as folder:
            app = FastAPI()
            store = SimpleNamespace(path=Path(folder) / 'store.db')
            discover.install(app, store, {'kw':'KWD'}, lambda x:x, SimpleNamespace(enabled=lambda:True, discover=lookup))
            with TestClient(app) as client:
                url = '/api/listings/discover?country=KW&topic=shoes.men.sneaker&filters='
                for invalid in ('size:none', 'shoes:custom', 'color:black,color:white', 'notes:amber', 'invalid'):
                    self.assertEqual(client.get(url + invalid).status_code, 422)
                result = client.get(url + 'shoes:nike,color:black').json()
                self.assertEqual(len(result['items']), 24)
                self.assertEqual(calls, ['men sneakers Nike Black'])

    def test_search_demand_by_market_expiry_and_ties(self):
        from findzia_listing_search import _cards
        from findzia_discover_rank import db_path
        from unittest.mock import Mock

        with tempfile.TemporaryDirectory() as folder:
            store = SimpleNamespace(path=Path(folder)/'listings.sqlite', ready=True, find=Mock(return_value=[]))
            _cards(store, 'سنيكرز نايكي mysecretwords 123456789', 'kw', 'ar', '')
            _cards(store, 'Nike sneakers', 'KW', 'en', '')
            _cards(store, 'watch', 'KW', 'en', '')
            _cards(store, 'ساعات', 'QA', 'ar', '')
            counts = discover.demand.read(store, 'KW')
            order = discover.demand.order(counts)
            self.assertLess(order.index('shoes'), order.index('watch'))
            self.assertIn('shoes.men.sneaker', order)
            self.assertIn('shoes:nike', order)
            self.assertNotIn('shoes', discover.demand.order(discover.demand.read(store, 'QA')))
            self.assertNotIn(b'mysecretwords', db_path(store).read_bytes())
            self.assertNotIn(b'123456789', db_path(store).read_bytes())
            rows = [dict(title=t, merchant='Example') for t in ['A', 'Nike', 'B']]
            discover.demand.rank(rows, counts)
            self.assertEqual([r['title'] for r in rows], ['Nike', 'A', 'B'])
            import time
            with patch('findzia_discover_rank.time.time', return_value=time.time()+31*86400):
                self.assertFalse(discover.demand.read(store, 'KW'))

class CatalogLimitTest(unittest.IsolatedAsyncioTestCase):
    async def test_larger_page_is_only_for_discovery(self):
        import httpx
        from findzia_one_catalog import OneCatalog

        limits = []

        def respond(request):
            params = json.loads(request.content)['params']['arguments']['catalog']
            limits.append(params['pagination']['limit'])
            return httpx.Response(200, json={'result': {'structuredContent': {'products': []}}})

        client = OneCatalog(['kw'], lambda x: None, transport=httpx.MockTransport(respond))
        await client.discover('sneakers', 'KW', 'ar')
        await client._search('sneakers', 'KW', 'ar')
        await client._search('sneakers', 'KW', 'ar', origin_country='KW')
        self.assertEqual(limits, [24, 12, 6])

    async def test_cursor_round_trip_only_when_more_products_available(self):
        import httpx
        from findzia_one_catalog import OneCatalog
        sent = []
        token = 'opaque+/=_token'

        def respond(request):
            params = json.loads(request.content)['params']['arguments']['catalog']
            sent.append(params['pagination'])
            page = {'cursor': token, 'has_next_page': len(sent) == 1}
            return httpx.Response(200, json={'result': {'structuredContent': {'products': [], 'pagination': page}}})

        client = OneCatalog(['kw'], lambda x:None, transport=httpx.MockTransport(respond))
        result = await client.discover('sneakers', 'KW', 'ar')
        self.assertEqual(result['cursor'], token)
        result = await client.discover('sneakers', 'KW', 'ar', cursor=result['cursor'])
        self.assertFalse(result['cursor'])
        self.assertEqual(sent, [{'limit':24}, {'limit':24, 'cursor':token}])
