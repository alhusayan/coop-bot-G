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
        self.assertEqual(set(tree), {"audio", "watch", "perfume", "bag", "sofa", "shoes", "coffee", "lighting"})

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
