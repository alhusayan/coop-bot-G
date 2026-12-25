import base64
import io
import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException
from PIL import Image

from findzia_listings import Listings, prepare, seller_contacts

GLASS = 'kitchen.drinkware.glasses'
CUP = 'kitchen.tableware.cups'


class PlacementTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Listings(str(Path(folder.name) / 'ads.db'))
        self.store.initialize()
        image = io.BytesIO()
        Image.new('RGB', (120, 160), 'blue').save(image, 'JPEG')
        self.payload = dict(kind='product', country='KW', title='Textured glass', description='Clear drinking glass',
                            price='2', consent=True, allow_chat=True, allow_call=False, allow_sms=False, whatsapp=False,
                            photo=base64.b64encode(image.getvalue()).decode())

    def product(self, **values):
        data = {**self.payload, **values}
        return {**prepare(data, {'kw': 'KWD'}, {'KWD': 3}), **seller_contacts(data, {})}

    def review(self):
        self.assertTrue(self.store.review_one(lambda row: ('approved', '', [], [], ('','','','',CUP))))

    def items(self, branch):
        return self.store.browse('kw', photo_products=True, branch=branch)['items']

    def test_path_survives_moderation_and_edit(self):
        key = self.store.submit('owner', self.product(market_path=GLASS))['id']
        self.assertFalse(self.items(GLASS))
        self.review()
        for branch in ['kitchen', 'kitchen.drinkware', GLASS]:
            item, = self.items(branch)
            self.assertEqual((item['id'], item['category_ar'],item['market_path']), (key, 'كاسات', GLASS))
        self.assertFalse(self.items(CUP))
        saved = self.store.edit_data('owner', key, encoded=True)
        self.assertEqual(saved['market_path'], GLASS)
        edit = dict(edit_id=key, revision=saved['revision'])
        self.store.submit('owner', self.product(market_path=CUP), **edit)
        self.assertFalse(self.items(GLASS))
        self.review()
        self.assertEqual(self.items(CUP)[0]['id'], key)
        self.assertFalse(self.items('kitchen.drinkware'))
        with self.assertRaises(HTTPException) as err:
            self.store.submit('owner', self.product(market_path=GLASS), **edit)
        self.assertEqual(err.exception.detail, 'edit_changed')

    def test_automatic_and_rejection(self):
        self.store.submit('owner', self.product())
        self.review()
        self.assertEqual(len(self.items(CUP)), 1)
        self.store.submit('owner', self.product(title='Other glass', market_path=GLASS), bulk=True)
        self.store.review_one(lambda row: ('rejected', 'unsafe', [], []))
        self.assertFalse(self.items(GLASS))

    def test_invalid_paths(self):
        for value in [[], None, 'kitchen.*', 'kitchen.not-a-branch']:
            with self.assertRaises(HTTPException) as err:
                self.product(market_path=value)
            self.assertEqual(err.exception.detail, 'market_path')
        with self.assertRaises(HTTPException) as err:
            self.product(kind='service', area='Kuwait',market_path=GLASS)
        self.assertEqual(err.exception.detail, 'market_path')
