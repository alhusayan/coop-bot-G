import asyncio
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch, AsyncMock
import httpx
from fastapi import FastAPI
import findzia_discover as discovery
from findzia_offer_album import Albums, storefront
from findzia_one_catalog import one_products
from findzia_market_providers import ebay_items

class AlbumTest(unittest.IsolatedAsyncioTestCase):
    async def test_preview(self):
        photos = [f'https://shop.example/cdn/shop/files/{i}.jpg' for i in range(7)]
        media = [dict(type='image',url=url) for url in photos]
        variant = dict(availability={'available':True}, requires={'shipping':True},
                       url='https://shop.example/products/bag?variant=17',
                       price=dict(currency='USD',amount=3299),media=media[:1])
        product = dict(title='Travel bag',variants=[variant],
                       media=media[:3]+[dict(type='video',url='https://shop.example/video.mp4')])
        rows = one_products([product],'KW')
        self.assertEqual(rows[0]['images'],photos[:3])
        catalog = SimpleNamespace(enabled=lambda:True,discover=AsyncMock(return_value=dict(items=rows,status='ok')))
        app = FastAPI()
        with tempfile.TemporaryDirectory() as tmp, patch.dict('os.environ',{},clear=True), \
             patch.object(discovery.findzia_store_review,'install',return_value=lambda items:items), \
             patch('findzia_offer_album.storefront',return_value=photos) as fetch:
            discovery.install(app,SimpleNamespace(path=tmp+'/list.db'),{'kw':'KWD'},lambda data:data,catalog)
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='https://api.example') as client:
                endpoint='/api/listings/discover'
                data=(await client.get(endpoint,params=dict(country='KW',q='travel bag'))).json()
                row,=data['items']
                self.assertEqual(row['images'],photos[:3])
                self.assertEqual(row['url'],variant['url'])
                self.assertNotIn('shopify',row)
                fetch.assert_not_called()
                reply=await client.get(endpoint+'/album',params=dict(key=row['album_key']))
                self.assertEqual(reply.json()['images'],photos)
                fetch.assert_awaited_once_with('shop.example','/products/bag.js')

    async def test_only_known_products(self):
        albums=Albums()
        self.assertEqual(await albums.get('arbitrary'),[])
        for url in ['https://shop.example/cart','https://shop.example/products/../account',
                    'https://shop.example:8080/products/bag','http://shop.example/products/bag']:
            self.assertFalse(albums.register(url))
        with patch.object(asyncio.get_running_loop(),'getaddrinfo',return_value=[(0,0,0,0,('127.0.0.1',443))]):
            self.assertEqual(await storefront('shop.example','/products/bag.js'),[])

    def test_ebay(self):
        row = dict(title='Bag',buyingOptions=['FIXED_PRICE'],price=dict(value='12',currency='USD'),
                   image=dict(imageUrl='https://i.ebayimg.com/a.png'),itemWebUrl='https://www.ebay.com/itm/12345',
                   additionalImages=[{},dict(imageUrl='https://i.ebayimg.com/b.png'),dict(imageUrl='https://other.example/c.jpg')])
        self.assertEqual(ebay_items({'itemSummaries':[row]})[0]['images'],['https://i.ebayimg.com/b.png'])
