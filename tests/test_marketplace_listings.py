import asyncio
import base64
import io
import json
import tempfile
import hashlib
import hmac
import os
import secrets

import phonenumbers
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from findzia_listing_review import classify_published, draft_product, draft_service, review, translate_listing, verdict
from findzia_firebase_phone import FirebasePhone
from findzia_listing_phone import PhoneChecks, TwilioVerify
from findzia_listing_search import add_results, supplement
from findzia_listings import SITE_MARKETS, Listings, install_listings, prepare
from findzia_services import install_services


def jpeg():
    img = Image.new('RGB', (160, 120), 'white')
    draw = ImageDraw.Draw(img)
    draw.rectangle((22, 10, 100, 75), fill='brown')
    draw.line((28, 70, 28, 105), fill='brown', width=8)
    draw.line((96, 70, 96, 105), fill='brown', width=8)
    out = io.BytesIO()
    img.save(out, format='JPEG')
    return base64.b64encode(out.getvalue()).decode()


def product(**updates):
    ad = dict(kind='product', title='Oak dining chair', description='كرسي طعام خشبي', phone='+96560000004',
              country='KW', area='Salmiya', price='١٢٫٥٠٠', consent=True, photo=jpeg())
    return {**ad, **updates}


def local(ad):
    return prepare(ad, {'kw':'KWD','us':'USD'}, {'KWD':3})


def yes(row):
    return 'approved', '', ['chair','dining','كرسي','طعام','خشبي'], ['السالمية','Salmiya']


class TestSender:
    ready = True

    def __init__(self):
        self.calls = []
        self.issued = {}

    def start(self, phone, language):
        code = f'{secrets.randbelow(1000000):06d}'
        sid = 'VE'+secrets.token_hex(16)
        self.calls.append((phone, code, language))
        self.issued[sid] = (phone, code)
        return sid

    def check(self, sid, phone, code):
        return self.issued.get(sid) == (phone, code)


class Accounts:
    origins = {'https://findzia.com'}
    def token(self, request):
        token = request.headers.get('authorization')
        if token not in ('Bearer owner','Bearer second'):
            raise HTTPException(401,'sign_in_required')
        return token
    def member(self, token):
        return {'id':token.split()[-1]}


class MarketplaceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Listings(str(Path(tmp.name)/'ads.db'))
        self.db.initialize()
        self.sender = TestSender()
        self.checks = PhoneChecks(self.db.connect, self.sender, b'test-only')
        self.verify('alice', '+96560000004')

    def verify(self, owner, phone):
        receipt = self.checks.request(owner, phone, 'ar')
        self.checks.confirm(owner, phone, receipt['challenge'], self.sender.calls[-1][1])

    def missing(self, key):
        for photo in (False, True):
            with self.assertRaises(HTTPException) as cm:
                self.db.public(key, photo)
            self.assertEqual(cm.exception.status_code,404)
        self.assertEqual(self.db.find('product','kw','chair'),[])

    def test_merchant_batch_limit_and_expiry(self):
        import findzia_bulk as bulk
        from datetime import datetime, timezone
        self.assertEqual(bulk.expiry('2099-03-01','kw'),int(datetime(2099,3,1,21,tzinfo=timezone.utc).timestamp()))
        for bad in ['2000-04-02','2099-02-31','2099-3-5','invalid']:
            with self.assertRaises(HTTPException):
                local(product(offer_until=bad))
        ad=local(product(offer_until='2099-03-01'))
        key=self.db.submit('alice',ad,bulk=True)['id']
        self.assertEqual(self.db.submit('alice',ad,bulk=True)['id'],key)
        self.missing(key)
        self.db.review_one(yes)
        card=self.db.browse('kw')['items'][0]
        self.assertEqual(card['offer_until'],'2099-03-01')
        self.assertTrue(self.db.public(key)['published'])
        with closing(self.db.connect()) as db, db:
            db.execute('UPDATE listings SET expires_at=1 WHERE id=?',(key,))
        self.missing(key)
        self.assertEqual(self.db.mine('alice')[0]['state'],'expired')
        self.assertFalse(self.db.find('product','kw','chair'))
        self.assertEqual(self.db.browse('kw')['items'],[])
        self.assertEqual(self.db.browse('kw')['groups'],[])
        for index in range(99):
            self.db.submit('alice',dict(ad,title='Oak chair '+str(100+index)),bulk=True)
        with self.assertRaises(HTTPException) as exc:
            self.db.submit('alice',dict(ad,title='Another chair'),bulk=True)
        self.assertEqual(exc.exception.detail,'bulk_daily')

    def test_import_requires_owner_phone_and_rights(self):
        app=FastAPI()
        app.state.findzia_accounts=Accounts()
        store=install_listings(app,{'kw':'KWD'},{'KWD':3},yes,self.db.path,sender=self.sender,
                               writer=lambda image, language:dict(title='Chair',description='Dining chair',keywords=['chair']))
        store.initialize()
        client=TestClient(app,headers={'Origin':'https://findzia.com','Authorization':'Bearer owner'})
        data=dict(phone='60000007',country='KW',source='file',
                  file=base64.b64encode('اسم المنتج,السعر,رابط الصورة,انتهاء العرض\nكرسي,5,https://shop.example/1.jpg,2099-04-01'.encode()).decode())
        endpoint='/api/listings/bulk/import'
        self.assertEqual(client.post(endpoint,json=data).status_code,422)
        data['rights']=True
        self.assertEqual(client.post(endpoint,json=data).status_code,403)
        self.verify('owner','+96560000007')
        row=client.post(endpoint,json=data).json()['items'][0]
        self.assertEqual((row['title'],row['offer_until']),('كرسي','2099-04-01'))
        draft={**data,'photo':jpeg(),'bulk':True}
        for _ in range(2):
            self.assertEqual(client.post('/api/listings/product-draft',json=draft).json()['suggestion']['title'],'Chair')
        res=client.post('/api/listings/bulk/submit',json=product(phone='60000007',offer_until=row['offer_until']))
        self.assertEqual(res.status_code,202)
        self.assertEqual(res.json()['state'],'queued')
        self.assertFalse(store.browse('kw')['items'])

    def test_bulk_image_reimport_and_quota(self):
        app=FastAPI()
        app.state.findzia_accounts=Accounts()
        store=install_listings(app,{'kw':'KWD'},{'KWD':3},yes,self.db.path,sender=self.sender)
        store.initialize()
        self.verify('owner','+96560000007')
        self.verify('second','+96560000008')
        client=TestClient(app,headers={'Origin':'https://findzia.com','Authorization':'Bearer owner'})
        endpoint='/api/listings/bulk/import'
        data=dict(phone='60000007',country='KW',rights=True,source='image',url='https://shop.example/item.jpg?v=1')
        owner=hashlib.sha256(b'owner').hexdigest()
        def seed(actions):
            with closing(store.connect()) as db, db:
                db.executemany('INSERT INTO listing_import_usage VALUES(?,?,?)',
                               [(owner,a,int(time.time())) for a in actions])
        seed(['image']*200)
        with patch('findzia_bulk.image_data',return_value=jpeg()) as get:
            self.assertEqual(client.post(endpoint,json=data).status_code,200)
            self.assertEqual(client.post(endpoint,json=data).status_code,200)
            self.assertEqual(get.call_count,1)
            self.assertEqual(client.post(endpoint,json=dict(data,rights=False)).status_code,422)
            self.assertEqual(client.post(endpoint,json=dict(data,phone='60000009')).status_code,403)
            self.assertEqual(client.post(endpoint,json=dict(data,phone='60000008'),
                                         headers={'Authorization':'Bearer second'}).status_code,200)
            self.assertEqual(get.call_count,2)
            seed(['img:'+str(i) for i in range(199)])
            self.assertEqual(client.post(endpoint,json=data).status_code,200)
            over=client.post(endpoint,json=dict(data,url='https://shop.example/item.jpg?v=2'))
            self.assertEqual(over.status_code,429)
            self.assertEqual(over.json()['detail'],'bulk_image_limit')
            self.assertEqual(get.call_count,2)

    def test_catalog_picks_first_usable_photo(self):
        import findzia_bulk as bulk
        items=[dict(title='A',images=[{},dict(src=''),dict(src='//cdn.example/photo.jpg')]),
               dict(title='B',images=[dict(src=None),dict(src='/image.png')]),
               dict(title='C',images=[])]
        with patch('findzia_bulk.download',return_value=json.dumps(dict(products=items))):
            self.assertEqual([p['image'] for p in bulk.storefront('https://store.example')],
                             ['https://cdn.example/photo.jpg','https://store.example/image.png',''])

    def test_general_storefront(self):
        import findzia_bulk as bulk
        pages={
            'https://shop.example/': '<a href="/shop">Products</a><a href="https://other.example/shop">Other</a>',
            'https://shop.example/shop': '''<script type="application/ld+json">{"@graph":[
             {"@type":"ItemList","itemListElement":[{"@type":"ListItem","item":{"@type":"Product",
             "name":"هدية","image":[{"url":"/one.jpg"}],"offers":{"price":"2.250","priceCurrency":"KWD"}}}]}]}</script>
             <a rel="next" href="?page=2">Next</a>''',
            'https://shop.example/shop?page=2': '''<div class="product-card"><img data-src="/one.jpg">
             <h3>هدية</h3><span class="price">2.250 KWD</span></div>
             <article class="product-item"><h2>قهوة عربية</h2><img src="//static.example/two.jpg">
             <span class="price">١٫٥٠٠ د.ك</span></article><a rel="next" href="/shop">Next</a>
             <a href="/category/unrelated">Other products</a>'''}
        def fetch(url,**opts):
            if not opts.get('page'):
                raise ValueError()
            return pages[url].encode(),url
        with patch('findzia_bulk.download',side_effect=fetch):
            rows=bulk.storefront('https://shop.example/')
            self.assertEqual([r['title'] for r in rows],['هدية','قهوة عربية'])
            self.assertEqual([r['price'] for r in rows],['2.250','1.500'])
            self.assertEqual([r['image'] for r in rows],['https://shop.example/one.jpg','https://static.example/two.jpg'])

    def test_public_product_formats(self):
        import findzia_bulk as bulk
        examples=[
            ('<div itemscope itemtype="https://schema.org/Product"><span itemprop="name">Handbag</span><img src="/bag.png"><meta itemprop="priceCurrency" content="KWD"><meta itemprop="price" content="52.000"></div>','52.000'),
            ('<meta property="og:title" content="Handbag"><meta property="og:image" content="/bag.png"><meta property="product:price:amount" content="8"><meta property="product:price:currency" content="KWD">','8'),
            ('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"products":[{"title":"Handbag","images":["/bag.png"],"price":5,"currency":"KWD"}]}}}</script>','5'),
            ('{"items":[{"title":"Handbag","image":"/bag.png","price":"12.5 KWD"}]}','12.5'),
            ('<rss xmlns:g="http://base.google.com/ns/1.0"><channel><item><title>Handbag</title><g:image_link>/bag.png</g:image_link><g:price>1.25 KWD</g:price></item></channel></rss>','1.25'),
            ('<div class="product-card"><img alt="Handbag" src="/bag.png"><span class="price">$400</span></div>',''),
            ('<div class="product-card"><img alt="Handbag" src="/bag.png"><span class="price">5 to 20 KWD</span></div>','')]
        for page,amount in examples:
            with self.subTest(page=page),patch('findzia_bulk.download',return_value=(page.encode(),'https://shop.example/bag')):
                rows=bulk.storefront('https://shop.example/bag')
                self.assertEqual(len(rows),1)
                self.assertEqual((rows[0]['image'],rows[0]['title'],rows[0]['price']),('https://shop.example/bag.png','Handbag',amount))

    def test_general_store_limits_and_failures(self):
        import findzia_bulk as bulk
        page='https://shop.example/new'
        products=[dict(name='Product '+str(i),image='/img/'+str(i),price='1 KWD') for i in range(140)]
        with patch('findzia_bulk.download',return_value=(json.dumps(products).encode(),page)):
            self.assertEqual(len(bulk.storefront(page)),100)
        for response,code in [(bulk.StoreBlocked(),'bulk_blocked'),(ValueError(),'bulk_store'),
                              ((b'<html>Empty page</html>',page),'bulk_empty')]:
            with patch('findzia_bulk.download',side_effect=[response]),self.assertRaises(HTTPException) as err:
                bulk.storefront(page)
            self.assertEqual(err.exception.detail,code)
        with patch('findzia_bulk.download',side_effect=[
                (b'<a href="/p/shoe">Shoe</a><a href="https://other.example/p/item">Skip</a>',page),
                (b'<meta property="og:type" content="product"><meta property="og:title" content="Shoe"><meta property="og:image" content="shoe.jpg">','https://shop.example/p/shoe')]) as get:
            self.assertEqual(bulk.storefront(page)[0]['image'],'https://shop.example/p/shoe.jpg')
            self.assertEqual(get.call_count,2)

    def test_general_import_endpoint(self):
        import gzip
        app=FastAPI()
        app.state.findzia_accounts=Accounts()
        store=install_listings(app,{'kw':'KWD'},{'KWD':3},yes,self.db.path,sender=self.sender)
        store.initialize()
        client=TestClient(app,headers={'Origin':'https://findzia.com','Authorization':'Bearer owner'})
        self.verify('owner','+96560000007')
        data=dict(phone='60000007',country='KW',source='store',rights=True,url='https://shop.example/new')
        endpoint='/api/listings/bulk/import'
        def page(code=200,html='',**headers):
            response=Mock(status=code,headers={'Content-Type':'text/html',**headers})
            response.stream.return_value=[gzip.compress(html.encode()) if 'Content-Encoding' in headers else html.encode()]
            return response
        address=[(None,None,None,None,('8.8.8.8',443))]
        with patch('findzia_bulk.socket.getaddrinfo',return_value=address),patch('findzia_bulk.urllib3.HTTPSConnectionPool') as pool:
            get=pool.return_value.__enter__.return_value.urlopen
            get.side_effect=[page(302,Location='https://www.shop.example/en/'),
                             page(html='<div class="product-card"><img alt="Coffee" src="1.png"><div class="price">1.950 KWD</div></div>',**{'Content-Encoding':'gzip'}),
                             page(403),page(html='<form><input type="password"></form>'),
                             page(302,Location='https://unrelated.example/')]
            self.assertEqual(client.post(endpoint,json=dict(data,rights=False)).status_code,422)
            get.assert_not_called()
            row=client.post(endpoint,json=data).json()['items'][0]
            self.assertEqual((row['title'],row['image'],row['price']),('Coffee','https://www.shop.example/en/1.png','1.950'))
            for err in ['bulk_blocked','bulk_blocked','bulk_store']:
                self.assertEqual(client.post(endpoint,json=data).json()['detail'],err)
            self.assertEqual(get.call_count,5)

    def test_import_formats(self):
        import findzia_bulk as bulk
        import zipfile
        buf=io.BytesIO()
        with zipfile.ZipFile(buf,'w') as z:
            z.writestr('xl/worksheets/sheet1.xml','''<worksheet><sheetData>
             <row><c r="A1" t="inlineStr"><is><t>price</t></is></c><c r="C1" t="inlineStr"><is><t>image_url</t></is></c></row>
             <row><c r="A2"><v>17</v></c><c r="C2" t="inlineStr"><is><t>https://shop.example/item</t></is></c></row>
             </sheetData></worksheet>''')
        self.assertEqual(bulk.spreadsheet(base64.b64encode(buf.getvalue()))[0]['price'],'17')
        with patch('findzia_bulk.download') as get:
            get.return_value=json.dumps({'products':[{'title':'Chair','variants':[{'price':'52'},{'price':'31'}]}]})
            self.assertEqual(bulk.storefront('https://shop.example')[0]['price'],'')
            get.return_value=json.dumps([{'name':'Table','prices':{'price':'12500','currency_code':'KWD','currency_minor_unit':3}}])
            self.assertEqual(bulk.storefront('https://shop.example')[0]['price'],'12.5')
        with patch('findzia_bulk.socket.getaddrinfo',return_value=[(None,None,None,None,('127.0.0.1',443))]):
            with self.assertRaises(ValueError):
                bulk.download('https://shop.example/item.jpg',True)

    def test_discovery_without_country_evidence_keeps_store_unlabelled(self):
        from findzia_one_catalog import OneCatalog
        from unittest.mock import AsyncMock
        catalog=OneCatalog({'kw':'Kuwait'},lambda row:None)
        catalog.enabled=lambda:True
        sample=dict(title='Watch',product_id='a',store='A',url='https://shop.example.com/p',
                    image='https://shop.example.com/image.jpg',market_scope='unknown',
                    currency='KWD',price_amount=9.5,shipping_evidence='catalog_filter',in_stock=True,
                    destination_country='KW')
        catalog._search=AsyncMock(return_value={'status':'ok','items':[sample,sample,
             dict(sample,product_id='b',url='https://example.com/b',destination_country='SA')]})
        app=FastAPI()
        install_listings(app,{'kw':'KWD'},{'KWD':3},yes,self.db.path,catalog=catalog)
        client=TestClient(app)
        path='/api/listings/discover?country=KW'
        client.get(path)
        catalog._search.assert_not_awaited()
        result=client.get(path+'&topic=watch').json()
        self.assertEqual(len(result['items']),1)
        self.assertEqual(result['items'][0]['scope'],'unknown')
        self.assertEqual(result['items'][0]['price'],9.5)

    def test_private_messages_and_account_isolation(self):
        class Members(Accounts):
            def token(self,request):
                value=request.headers.get('authorization')
                if value in ('Bearer alice','Bearer visitor'):
                    return value
                return super().token(request)
        app=FastAPI()
        app.state.findzia_accounts=Members()
        store=install_listings(app,{'kw':'KWD'},{'KWD':3},yes,self.db.path)
        store.initialize()
        client=TestClient(app)
        url='/api/listings/chat/'
        seller={'Authorization':'Bearer alice','Origin':'https://findzia.com'}
        buyer={**seller,'Authorization':'Bearer second'}
        other={**seller,'Authorization':'Bearer visitor'}
        def send(who,**payload):
            return client.post(url+'action',headers=who,json=payload)
        ad=store.submit('alice',local(product()))['id']
        draft=dict(action='send',body='Hello',nonce='1'*32,listing=ad)
        self.assertEqual(send(buyer,**draft).status_code,403)
        store.review_one(yes)
        self.assertEqual(client.get(url+'inbox').status_code,401)
        self.assertEqual(send(seller,**draft).status_code,403)
        self.assertEqual(send({**buyer,'Origin':'https://example.org'},**draft).status_code,403)
        self.assertEqual(send(buyer,**{**draft,'body':' '}).status_code,422)
        self.assertEqual(send(buyer,**{**draft,'body':'x'*1001}).status_code,422)
        self.assertEqual(client.get(url+'history?listing='+ad,headers=buyer).json()['items'],[])
        self.assertFalse(client.get(url+'inbox',headers=seller).json()['items'])
        first=send(buyer,**draft).json()
        self.assertEqual(first,send(buyer,**draft).json())
        key=first['thread']
        history=url+'history?thread='+key
        self.assertEqual(client.get(history,headers=other).status_code,404)
        self.assertFalse(client.get(url+'history?listing='+ad,headers=other).json()['items'])
        self.assertEqual(send(other,action='send',thread=key,body='No',nonce='2'*32).status_code,404)
        self.assertEqual(send(other,action='block',thread=key).status_code,404)
        self.assertTrue(client.get(url+'unread',headers=seller).json()['unread'])
        inbox=client.get(url+'inbox',headers=seller)
        self.assertNotIn('second',inbox.text)
        self.assertNotIn('+965',inbox.text)
        self.assertEqual(inbox.headers['cache-control'],'no-store')
        self.assertEqual(inbox.json()['items'][0]['preview'],'Hello')
        self.assertTrue(send(seller,action='read',thread=key,through=first['id']).json()['ok'])
        self.assertFalse(client.get(url+'unread',headers=seller).json()['unread'])
        answer=dict(action='send',thread=key,body='هلا',nonce='2'*32)
        self.assertEqual(send(seller,**answer).status_code,200)
        fresh=client.get(history+'&after='+str(first['id']),headers=buyer).json()['items']
        self.assertEqual(len(fresh),1)
        self.assertFalse(fresh[0]['mine'])
        self.assertEqual(fresh[0]['body'],'هلا')
        self.assertTrue(send(seller,action='block',thread=key).json()['ok'])
        self.assertEqual(send(buyer,**{**draft,'nonce':'3'*32}).status_code,403)
        self.assertTrue(send(seller,action='unblock',thread=key).json()['ok'])
        store.withdraw('alice',ad)
        self.assertEqual(send(seller,**answer).status_code,403)
        self.assertFalse(client.get(history,headers=buyer).json()['writable'])
        with closing(store.connect()) as db,db:
            db.execute('UPDATE chat_messages SET created=0')
        store.clean_old()
        self.assertFalse(client.get(url+'inbox',headers=buyer).json()['items'])

    def test_discovery_permitted_prices_and_market(self):
        from findzia_merchant_catalog import replace_feed
        folder=Path(self.db.path).parent
        feed=folder/'stock.csv'
        feed.write_text('id,title,merchant,price,currency,link,image\n1,Gold watch,Merchant,29,KWD,https://example.com/buy,https://example.com/image.png\n')
        path=folder/'feed.db'
        replace_feed(path,feed,source='fixture',market='KW',ttl_hours=1,authorized=True)
        with patch.dict(os.environ,FINDZIA_MERCHANT_CATALOG_DB=str(path)):
            app=FastAPI()
            install_listings(app,{'kw':'KWD','sa':'SAR'},{'KWD':3},yes,self.db.path)
        client=TestClient(app)
        url='/api/listings/discover?country='
        self.assertEqual(client.get(url+'SA').json()['items'],[])
        self.assertEqual(client.get(url+'KW&topic=bad').status_code,422)
        self.assertEqual(client.get(url+'KW&topic=watch').json()['items'][0]['price'],'29')
        self.assertEqual(client.get(url+'KW').json()['items'][0]['url'],'https://example.com/buy')
        with patch('findzia_discover.time.time',return_value=time.time()+7200):
            self.assertEqual(client.get(url+'KW').json()['items'],[])

    def test_recognized_photo_query_includes_local_listing_once(self):
        key=self.db.submit('alice',local(product()))['id']
        self.db.review_one(yes)
        async def source():
            for event in ({'event':'start'},{'event':'query','query':'oak chair'},{'event':'done','count':0}):
                yield (json.dumps(event)+'\n').encode()
        async def run():
            for photo in (jpeg(),base64.b64encode(b'no visual match').decode()):
                events=[json.loads(e) async for e in supplement(source(),self.db,'','kw','en',photo)]
                self.assertEqual([e['item']['listing_id'] for e in events if e['event']=='result'],[key])
                self.assertEqual(events[-1]['count'],1)
                result=await add_results(self.db,{'query':'oak chair','results':[]},'','kw','en',photo)
                self.assertEqual(len(result['results']),1)
                abroad=await add_results(self.db,{'query':'oak chair','results':[]},'','sa','en',photo)
                self.assertEqual(abroad['results'],[])
        asyncio.run(run())

    def test_feed_only_includes_approved_photographed_products(self):
        app = FastAPI()
        store = install_listings(app, {'kw':'KWD','us':'USD'}, {'KWD':3}, yes, self.db.path)
        store.initialize()
        client = TestClient(app)
        url = '/api/listings/browse?country=KW'
        feed = url + '&photo_products=true'
        key = store.submit('alice', local(product()))['id']
        self.assertEqual(client.get(feed).json()['items'], [])
        store.review_one(yes)
        for name, photo in [('Repair', jpeg()), ('Install', None)]:
            store.submit('alice', local(product(kind='service', title=name, photo=photo)))
            store.review_one(yes)
        self.assertEqual(len(client.get(url).json()['items']), 3)
        self.assertEqual([ad['id'] for ad in client.get(feed).json()['items']], [key])
        self.assertEqual(store.browse('us', photo_products=True)['items'], [])
        with closing(store.connect()) as db, db:
            db.execute('UPDATE listings SET photo=NULL WHERE id=?', (key,))
        self.assertEqual(client.get(feed).json()['items'], [])

    def test_gallery_and_marketplace_are_gated_by_the_same_review(self):
        app = FastAPI()
        app.state.findzia_accounts = Accounts()
        directory = install_listings(app, {'kw':'KWD','us':'USD'}, {'KWD':3}, yes, self.db.path)
        directory.initialize()
        client = TestClient(app)
        key = directory.submit('alice', local(product(extra_photos=[jpeg()]*4)))['id']
        photo_url = '/api/listings/'+key+'/photo?position=4'
        browse = '/api/listings/browse?country=KW'
        self.assertEqual(client.get(photo_url).status_code, 404)
        self.assertEqual(client.get(browse).json()['groups'], [])
        approved = dict(decision='approve',reason='clear',confidence=.95,terms=['chair','كرسي'],
                        areas=['Salmiya'],section_en='Furniture',section_ar='أثاث',
                        category_en='Chairs',category_ar='كراسي')
        with patch('findzia_listing_review.generate', return_value=approved) as generate:
            directory.review_one(lambda row: review(row, key='fixture', model='test'))
        self.assertEqual(len(generate.call_args.args[0]), 6)
        self.assertEqual(directory.public(key)['extra_count'], 4)
        self.assertEqual(client.get(photo_url).status_code, 200)
        self.assertEqual(client.get('/api/listings/'+key+'/photo?small=true').status_code, 200)
        for q in ('chair','كرسي','طعام','Chairs'):
            data = client.get(browse, params={'country':'KW','q':q,'section':'furniture','category':'chairs'}).json()
            self.assertEqual(data['groups'][0]['department_ar'], 'أثاث')
            self.assertEqual(data['items'][0]['id'], key)
            self.assertFalse({'phone','owner','seller_email','photo'} & data['items'][0].keys())
        self.assertEqual(directory.browse('US')['items'], [])
        self.assertEqual(directory.browse('kw',section='Cars')['items'], [])
        self.assertEqual(client.get(browse+'&cursor=invalid').status_code, 422)
        directory.withdraw('alice', key)
        self.assertEqual(client.get(photo_url).status_code, 404)
        self.assertEqual(client.get(browse).json()['groups'], [])
        with closing(directory.connect()) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM listing_photos').fetchone()[0], 0)

    def test_existing_approved_ads_gain_labels_without_resubmission(self):
        key = self.db.submit('alice', local(product()))['id']
        self.assertFalse(self.db.classify_missing(yes))
        self.db.review_one(yes)
        self.assertEqual(self.db.browse('kw')['groups'][0]['department'], 'Products')
        labels = dict(index=0,section_en='Furniture',section_ar='أثاث',category_en='Chairs',category_ar='كراسي')
        classify = lambda rows: classify_published(rows, key='fixture',model='test')
        with patch('findzia_listing_review.generate', return_value=[labels]) as generate:
            self.assertTrue(self.db.classify_missing(classify))
            self.assertFalse(self.db.classify_missing(classify))
        sent = json.loads(generate.call_args.args[0][0]['text'])
        self.assertEqual(set(sent[0]), {'kind','title','description','index'})
        self.assertEqual(self.db.browse('kw',section='Furniture')['items'][0]['id'], key)
        self.assertEqual(self.db.public(key)['title'], product()['title'])

    def test_listing_languages_for_existing_and_new_offers(self):
        app = FastAPI()
        app.state.findzia_accounts = Accounts()
        translate = lambda ad, langs: translate_listing(ad, langs, key='fixture', model='test')
        store = install_listings(app, {'kw':'KWD'}, {}, yes, self.db.path, translator=translate)
        store.initialize()
        client = TestClient(app)
        key = store.submit('alice', local(product()))['id']
        path = '/api/listings/'+key
        self.assertEqual(client.get(path+'?lang=ar').status_code,404)
        self.assertFalse(store.translate_next(translate))
        store.review_one(yes)
        # Simulate the upgrade on a previously approved listing.
        with closing(store.connect()) as db, db:
            db.execute('DELETE FROM listing_copy')
        store.initialize()
        ar = dict(title='كرسي طعام', description='كرسي خشبي',area='السالمية')
        en = dict(title='Oak dining chair', description='Wooden chair',area='Salmiya')
        with patch('findzia_listing_review.generate', return_value={'ar':ar,'en':en}) as gen:
            self.assertTrue(store.translate_next(translate))
            sent = json.loads(gen.call_args.args[0][0]['text'])
            self.assertEqual(set(sent['listing']),{'title','description','kind','area'})
            self.assertEqual(set(sent['targets']),{'ar','en'})
            self.assertFalse(store.translate_next(translate))
        data = client.get(path+'?lang=ar').json()
        self.assertEqual(data['title'],ar['title'])
        self.assertEqual(data['description'],ar['description'])
        self.assertEqual(data['english'],{'title':en['title'],'description':en['description']})
        self.assertEqual(data['price'],'12.500')
        self.assertEqual(data['area'],'السالمية')
        self.assertNotIn('translating',data)
        self.assertNotIn('english',client.get(path+'?lang=en').json())
        self.assertEqual(client.get(path).json()['description'],product()['description'])
        card = client.get('/api/listings/browse?country=KW&lang=ar').json()['items'][0]
        self.assertEqual(card['title'],ar['title'])
        self.assertEqual(card['english'],{'title':en['title']})
        self.assertNotIn('description',card)
        self.assertNotIn('phone',card)
        self.assertNotIn('translating',client.get(path+'?lang=xyz').json())
        self.assertTrue(client.get(path+'?lang=fr').json()['translating'])
        self.assertTrue(store.translate_next(lambda ad, langs: {'fr':dict(en,title='Chaise',description='Chaise en bois')}))
        french = client.get(path+'?lang=fr').json()
        self.assertEqual(french['title'],'Chaise')
        self.assertEqual(french['english']['description'],'Wooden chair')
        self.assertFalse(store.translate_next(translate))
        store.withdraw('alice', key)
        self.assertEqual(client.get(path+'?lang=fr').status_code,404)
        with closing(store.connect()) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM listing_copy').fetchone()[0],0)

    def test_arabic_translation_refresh_keeps_existing_text_until_ready(self):
        key = self.db.submit('alice',local(product()))['id']
        self.db.review_one(yes)
        with closing(self.db.connect()) as db, db:
            db.execute('DROP INDEX listing_copy_pending')
            db.execute('ALTER TABLE listing_copy DROP COLUMN pending')
            db.execute("UPDATE listing_copy SET title='كرسي', description='قديم',area='السالمية' WHERE lang='ar'")
            db.execute("UPDATE listing_copy SET title='Chair', description='Original',area='Salmiya' WHERE lang='en'")
        self.db.initialize()
        before = self.db.public(key)
        self.assertTrue(self.db.localized([before],'ar'))
        self.assertEqual(before['description'],'قديم')
        writer = Mock(return_value={'ar':dict(title='كرسي',description='كرسي خشبي',area='السالمية')})
        self.db.translate_next(writer)
        self.assertEqual(writer.call_args.args[1],['ar'])
        self.db.initialize()
        after = self.db.public(key)
        self.assertFalse(self.db.localized([after],'ar'))
        self.assertEqual(after['description'],'كرسي خشبي')
        self.assertEqual(after['english']['description'],'Original')
        self.assertFalse(self.db.translate_next(writer))

    def test_service_translation_preserves_name_and_rejects_unsafe_output(self):
        key = self.db.submit('alice',local(product(kind='service', title='Ali', description='نجارة',photo=None)))['id']
        self.db.review_one(yes)
        self.db.translate_next(lambda ad, langs: {
            'ar':dict(title='Ali',description='نجارة',area='السالمية'),
            'en':dict(title='Ali',description='Carpentry',area='Salmiya')})
        ad = self.db.public(key)
        self.assertFalse(self.db.localized([ad],'ar'))
        self.assertEqual(ad['english'], {'description':'Carpentry'})
        self.assertTrue(self.db.localized([ad],'de'))
        self.db.translate_next(lambda ad, langs: {'de':dict(title='Ali',description='https://spam.invalid',area='Salmiya')})
        german = self.db.public(key)
        self.assertTrue(self.db.localized([german],'de'))
        self.assertEqual(german['description'],'Carpentry')
        self.assertFalse(self.db.translate_next(yes))
        self.assertTrue(self.db.localized([self.db.public(key)],'es'))
        def withdraw_during_translation(ad,langs):
            self.db.withdraw('alice',key)
            return {'es':dict(title='Ali',description='Carpintería',area='Salmiya')}
        self.db.translate_next(withdraw_during_translation)
        with closing(self.db.connect()) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM listing_copy').fetchone()[0],0)

    def test_gallery_bounds_and_rejection(self):
        for bad in ('photo', [jpeg()]*5, ['invalid']):
            with self.assertRaises(HTTPException):
                local(product(extra_photos=bad))
        key = self.db.submit('alice', local(product(extra_photos=[jpeg()])))['id']
        self.db.review_one(lambda _: ('changes','photo',[],[]))
        self.assertEqual(self.db.browse('kw')['items'], [])
        with self.assertRaises(HTTPException):
            self.db.public(key,True,1)
        with closing(self.db.connect()) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM listing_photos').fetchone()[0], 0)

    def test_review_gate_local_search_media_and_withdrawal(self):
        ad=product(keywords='armchair، reading chair')
        item=self.db.submit('alice',local(ad))
        self.assertEqual(self.db.submit('alice',local(ad))['id'], item['id'])
        self.missing(item['id'])
        self.db.review_one(yes)
        saved=self.db.public(item['id'])
        self.assertEqual((saved['price'],saved['currency']),('12.500','KWD'))
        for query in ('oak chair','كرسي طعام','armchair','reading chair'):
            matches=self.db.find('product','KW',query)
            self.assertEqual([row['id'] for row in matches],[item['id']])
        self.assertFalse(self.db.find('product','US','chair'))
        self.assertFalse(self.db.find('product','kw','garden chair'))
        self.assertTrue(self.db.find('product','kw','',photo=base64.b64decode(ad['photo'])))
        with self.assertRaises(HTTPException):
            self.db.withdraw('bob',item['id'])
        self.db.withdraw('alice',item['id'])
        self.missing(item['id'])
        self.assertFalse(self.db.find('product','kw','',photo=base64.b64decode(ad['photo'])))

    def test_retry_restart_and_withdrawal_while_reviewing(self):
        key=self.db.submit('alice',local(product()))['id']
        self.db.review_one(Mock(side_effect=TimeoutError))
        self.missing(key)
        restarted=Listings(self.db.path)
        restarted.initialize()
        self.assertEqual(restarted.owned('alice',key)['state'],'queued')
        with closing(restarted.connect()) as db,db:
            db.execute('UPDATE listings SET due=0')
        def withdraw_during_review(row):
            restarted.withdraw('alice',key)
            return yes(row)
        restarted.review_one(withdraw_during_review)
        self.missing(key)

    def test_decline_is_private_and_correction_starts_new_review(self):
        key=self.db.submit('alice',local(product()))['id']
        self.db.review_one(lambda row: ('changes','photo',[],[]))
        self.assertEqual(self.db.owned('alice',key)['reason'],'photo')
        self.missing(key)
        revised=self.db.submit('alice',local(product(description='Solid oak frame')))['id']
        self.assertNotEqual(revised,key)
        self.assertEqual(self.db.owned('alice',revised)['state'],'queued')
        self.db.review_one(lambda row:('rejected','prohibited',[],[]))
        self.missing(revised)

    def test_spam_validation_and_server_owned_fields(self):
        for updates in ({'price':'-5'},{'phone':'123'},{'photo':'bad'},{'consent':False},
                        {'title':'https://invalid.test'},{'country':'??'}):
            with self.subTest(updates=updates), self.assertRaises(HTTPException):
                local(product(**updates))
        ad=local(product(state='approved',approved=True,owner='bob',currency='GBP'))
        item=self.db.submit('alice',ad)
        self.assertEqual(item['state'],'queued')
        self.assertEqual(ad['currency'],'KWD')
        with self.assertRaises(HTTPException) as duplicate:
            self.db.submit('alice',local(product(price='18',whatsapp=True)))
        self.assertEqual(duplicate.exception.status_code,409)
        for n in range(4):
            self.db.submit('alice',local(product(title='Table model '+str(n+10))))
        with self.assertRaises(HTTPException) as rate:
            self.db.submit('alice',local(product(title='Another product')))
        self.assertEqual(rate.exception.status_code,429)

    def test_stream_rest_and_single_credit_evidence(self):
        from findzia_billing import ResultEvidence
        async def source():
            for event in ({'event':'start'},{'event':'snapshot','results':[]},{'event':'done','count':0}):
                yield (json.dumps(event)+'\n').encode()
        async def go():
            evidence=ResultEvidence()
            evidence.streaming=True
            entries=[]
            async for raw in supplement(source(),self.db,'oak chair','kw','ar',''):
                evidence.consume(raw)
                entries.append(json.loads(raw))
            self.assertEqual(entries[-1]['count'],1)
            self.assertEqual(len(evidence.rows),1)
            self.assertEqual(next(e for e in entries if e['event']=='result')['item']['price_amount'],12.5)
            data=await add_results(self.db,{'results':[],'local_results':[],'local_count':0},
                                   'كرسي','kw','ar')
            self.assertEqual(data['local_count'],1)
            self.assertIn('listing?id=',data['results'][0]['url'])
        self.db.submit('alice',local(product()))
        self.db.review_one(yes)
        asyncio.run(go())

    def test_routes_require_owner_and_paid_service_search_can_use_directory(self):
        app=FastAPI()
        app.state.findzia_accounts=Accounts()
        directory=install_listings(app, {'kw':'KWD'}, {'KWD':3}, yes, self.db.path)
        directory.initialize()
        install_services(app,None,{'kw':'Kuwait'},lambda:False,directory=directory)
        client=TestClient(app)
        h={'Authorization':'Bearer owner','Origin':'https://findzia.com'}
        ad=product(kind='service',title='ورشة الريان',description='صيانة تكييف',photo='',whatsapp=True)
        self.assertEqual(client.post('/api/listings',json=ad,headers={'Origin':h['Origin']}).status_code,401)
        self.assertEqual(client.post('/api/listings',json=ad,headers={'Authorization':h['Authorization']}).status_code,403)
        self.assertEqual(client.post('/api/listings',json={**ad,'phone_verified':True},headers=h).json()['detail'],'verify_phone')
        with closing(self.db.connect()) as db,db:
            db.execute('UPDATE listing_phone_checks SET created=created-65')
        self.verify('owner', '+96560000004')
        key=client.post('/api/listings',json=ad,headers=h).json()['id']
        self.assertEqual(client.get('/api/listings/'+key).status_code,404)
        self.assertEqual(client.get('/api/listings/'+key+'/draft',headers={'Authorization':'Bearer second'}).status_code,404)
        self.assertEqual(client.get('/api/listings/'+key+'/draft',headers=h).json()['title'],ad['title'])
        directory.review_one(lambda _:('approved','',['AC','تكييف','air conditioning'],['السالمية','Salmiya']))
        for query,area in [('AC','Salmiya'),('تكييف','السالمية'),('AC','Kuwait')]:
            body={'query':query,'area':area,'country':'kw','language':'ar'}
            row=client.post('/api/services/search',json=body).json()['items'][0]
            self.assertEqual(row['source'],'findzia_listing')
            self.assertEqual(row['whatsapp'],'https://wa.me/96560000004')
        self.assertEqual(directory.find('service','kw','AC',area='الجهراء',country_name='Kuwait'),[])
        response=client.get('/api/listings/'+key)
        self.assertEqual(response.headers['Cache-Control'],'no-store')
        self.assertNotIn('owner',response.json())
        self.assertEqual(client.post('/api/listings/'+key+'/withdraw',headers=h).status_code,200)
        self.assertEqual(client.get('/api/listings/'+key).status_code,404)

    def test_public_seller_contacts_are_opt_in_and_owned(self):
        app=FastAPI()
        accounts=Accounts()
        app.state.findzia_accounts=accounts
        directory=install_listings(app, {'kw':'KWD'}, {'KWD':3}, yes, self.db.path)
        directory.initialize()
        client=TestClient(app)
        h={'Authorization':'Bearer owner','Origin':'https://findzia.com'}
        member={'id':'alice','email':'merchant+shop@example.test','name':'Acme Store'}
        choices={'whatsapp':True,'seller_name':'Acme Store','seller_email':member['email']}
        with patch.object(accounts,'member',return_value=member):
            self.assertEqual(client.post('/api/listings',json=product(seller_email='other@example.test'),headers=h).status_code,422)
            key=client.post('/api/listings',json=product(),headers=h).json()['id']
            path='/api/listings/'+key
            directory.review_one(yes)
            ad=client.get(path).json()
            self.assertEqual((ad['seller_name'],ad['seller_email']),('',''))
            self.assertEqual(client.post(path+'/contacts',json=choices,headers=h).json()['state'],'queued')
            self.assertEqual(client.get(path).status_code,404)
            directory.review_one(yes)
            ad=client.get(path).json()
            self.assertEqual((ad['seller_name'],ad['seller_email'],ad['whatsapp']),('Acme Store',member['email'],1))
            hidden={'whatsapp':False,'seller_email':'','seller_name':''}
            self.assertEqual(client.post(path+'/contacts',json=hidden,headers=h).json()['state'],'approved')
            self.assertEqual(client.get(path).json()['seller_email'],'')
            other=client.post('/api/listings',headers=h,json=product(title='Leather armchair',**choices)).json()['id']
            directory.review_one(yes)
            self.assertEqual(client.get('/api/listings/'+other).json()['seller_email'],member['email'])
            member['email']='hidden@privaterelay.appleid.com'
            self.assertEqual(client.post(path+'/contacts',json={**choices,'seller_email':member['email']},headers=h).status_code,422)
        self.assertEqual(client.post(path+'/contacts',json=hidden,headers={**h,'Authorization':'Bearer second'}).status_code,404)

    def test_phone_challenge_is_bound_limited_and_single_use(self):
        phone, owner = '+96560000005', 'bob'
        req = self.checks.request(owner, phone, 'en')
        code = self.sender.calls[-1][1]
        wrong = '000000' if code != '000000' else '111111'
        for who, number in [('alice',phone), (owner,'+96560000006')]:
            with self.assertRaises(HTTPException):self.checks.confirm(who, number, req['challenge'], code)
        with self.assertRaises(HTTPException) as rate:self.checks.request(owner, phone, 'en')
        self.assertEqual(rate.exception.status_code, 429)
        with self.assertRaises(HTTPException):self.checks.confirm(owner, phone, req['challenge'], wrong)
        with closing(self.db.connect()) as db:
            record = db.execute('SELECT digest, tries FROM listing_phone_checks WHERE id=?',(req['challenge'],)).fetchone()
        self.assertNotEqual(record['digest'],code)
        self.assertEqual(record['tries'],1)
        translated = code.translate(str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩'))
        self.assertTrue(self.checks.confirm(owner, phone, req['challenge'], translated)['verified'])
        with self.assertRaises(HTTPException):self.checks.confirm(owner, phone, req['challenge'], code)
        calls = len(self.sender.calls)
        self.assertTrue(self.checks.request(owner, phone, 'en')['verified'])
        self.assertEqual(len(self.sender.calls),calls)
        with self.assertRaises(HTTPException):self.db.submit(owner,local(product(phone='+96560000006')))
        with closing(self.db.connect()) as db,db:
            db.execute('UPDATE listing_verified_phones SET expires=0 WHERE owner=?',(owner,))
        with self.assertRaises(HTTPException):self.db.submit(owner,local(product(phone=phone)))

    def test_expiry_guess_limit_resend_and_failed_delivery(self):
        phone = '+96560000007'
        req = self.checks.request('c',phone,'ar')
        code = self.sender.calls[-1][1]
        wrong = '000001' if code != '000001' else '111111'
        for _ in range(5):
            with self.assertRaises(HTTPException):self.checks.confirm('c',phone,req['challenge'],wrong)
        with self.assertRaises(HTTPException):self.checks.confirm('c',phone,req['challenge'],code)
        with patch('findzia_listing_phone.time.time',return_value=time.time()+65):
            new = self.checks.request('c',phone,'ar')
        self.assertNotEqual(req['challenge'],new['challenge'])
        with patch('findzia_listing_phone.time.time',return_value=time.time()+400):
            with self.assertRaises(HTTPException):self.checks.confirm('c',phone,new['challenge'],self.sender.calls[-1][1])
        self.sender.start = Mock(side_effect=HTTPException(503, 'otp_unavailable'))
        with self.assertRaises(HTTPException):self.checks.request('d','+96560000008','ar')
        with closing(self.db.connect()) as db:
            self.assertEqual(db.execute("SELECT sent FROM listing_phone_checks WHERE owner='d'").fetchone()[0],0)

    def test_markets_draft_and_verification_endpoints(self):
        app=FastAPI()
        app.state.findzia_accounts=Accounts()
        photo_writer=Mock(return_value={'title':'Oak chair','description':'Brown chair with curved legs.','keywords':['dining chair','seat'],'price':'20'})
        directory=install_listings(app,{'kw':'KWD','sa':'SAR','af':'AFN'},{'KWD':3},yes,self.db.path,
                                   sender=self.sender,otp_secret=b'test-only',writer=photo_writer)
        directory.initialize()
        c=TestClient(app)
        h={'Authorization':'Bearer owner','Origin':'https://findzia.com'}
        self.assertEqual(c.get('/api/listings/markets').json()['markets'],{'KW':'KWD','SA':'SAR'})
        item=product(country='AF',currency='USD')
        self.assertEqual(c.post('/api/listings',json=item,headers=h).json()['detail'],'market')
        data=dict(phone='٦٠٠٠٠٠٠٥',country='KW',language='ar')
        self.assertEqual(c.post('/api/listings/phone/request',json=data,headers=h).json()['detail'],'otp_consent')
        data['sms_consent']='listing-sms-v1'
        self.assertEqual(c.post('/api/listings/phone/request',json=data).status_code,403)
        received=c.post('/api/listings/phone/request',json=data,headers=h).json()
        self.assertNotIn('code',received)
        self.assertEqual(self.sender.calls[-1][0],'+96560000005')
        self.assertTrue(c.post('/api/listings/phone/confirm',headers=h,json={
            **data,'challenge':received['challenge'],'code':self.sender.calls[-1][1]}).json()['verified'])
        resp=c.post('/api/listings',headers=h,json=product(phone=data['phone'],currency='USD'))
        self.assertEqual(resp.status_code,202)
        self.assertEqual(c.post('/api/listings/product-draft',json={'photo':jpeg()}).status_code,403)
        guest={'Origin':h['Origin']}
        self.assertEqual(c.post('/api/listings/product-draft',json={'photo':jpeg()},headers=guest).json()['suggestion']['keywords'],'dining chair, seat')
        self.assertEqual(c.post('/api/listings/product-draft',json={'photo':jpeg()},headers=guest).status_code,429)
        self.assertEqual(c.post('/api/listings',json=product(),headers=guest).status_code,401)
        photo={'photo':jpeg(),'language':'ar','phone':'should not be shared','price':'899'}
        result=c.post('/api/listings/product-draft',json=photo,headers=h).json()['suggestion']
        self.assertEqual(result,{'title':'Oak chair','description':'Brown chair with curved legs.','keywords':'dining chair, seat'})
        self.assertEqual(len(photo_writer.call_args.args),2)
        self.assertEqual(photo_writer.call_args.args[1],'ar')
        self.assertEqual(c.post('/api/listings/product-draft',json=photo,headers=h).status_code,429)
        self.assertEqual(len(directory.mine('owner')),1)

    def test_sms_service_auth_and_managed_code_contract(self):
        service, account, key, sid = ('VA'+'a'*32, 'AC'+'b'*32, 'SK'+'c'*32, 'VE'+'d'*32)
        env={'TWILIO_VERIFY_SERVICE_SID':service,'TWILIO_ACCOUNT_SID':account,'TWILIO_API_KEY_SID':key,
             'TWILIO_API_KEY_SECRET':'only-test'}
        with patch.dict(os.environ,env,clear=True):
            provider=TwilioVerify()
        number='+96560000008'
        pending={'sid':sid,'service_sid':service,'to':number,'channel':'sms','status':'pending'}
        response=Mock(status_code=200)
        with patch('findzia_listing_phone.requests.request',return_value=response) as send:
            response.json.return_value={'sid':service,'account_sid':account,'code_length':6}
            provider.refresh()
            self.assertTrue(provider.ready)
            response.json.return_value=pending
            self.assertEqual(provider.start(number,'ar'),sid)
            self.assertEqual(send.call_args.kwargs['auth'],(key,'only-test'))
            self.assertEqual(send.call_args.kwargs['data'],{'To':number,'Channel':'sms','Locale':'ar'})
            self.assertFalse(send.call_args.kwargs['allow_redirects'])
            provider.start(number,'')
            self.assertNotIn('Locale',send.call_args.kwargs['data'])
            provider.start(number,'zh')
            self.assertEqual(send.call_args.kwargs['data']['Locale'],'zh-CN')
            unavailable_translation=Mock(status_code=404)
            unavailable_translation.json.return_value={'code':20404}
            send.side_effect=[unavailable_translation,response]
            self.assertEqual(provider.start(number,'ur'),sid)
            self.assertNotIn('Locale',send.call_args.kwargs['data'])
            send.side_effect=None
            self.assertFalse(provider.check(sid,number,'111111'))
            response.json.return_value={**pending,'status':'approved','valid':True}
            self.assertTrue(provider.check(sid,number,'222222'))
            self.assertEqual(send.call_args.kwargs['data'],{'VerificationSid':sid,'Code':'222222'})
            for override in ({'to':'+96560000009'},{'service_sid':'wrong'},{'sid':'other'},{'channel':'call'}):
                response.json.return_value={**pending,'status':'approved','valid':True,**override}
                with self.assertRaises(HTTPException):provider.check(sid,number,'222222')
            for status, code, detail in [(403,60605,'otp_route'),(400,60220,'otp_route'),
                                        (429,60203,'otp_limit'),(400,60205,'otp_mobile'),(401,20003,'otp_unavailable')]:
                response.status_code=status
                response.json.return_value={'code':code}
                with self.assertRaises(HTTPException) as error:provider.start(number,'en')
                self.assertEqual(error.exception.detail,detail)
            response.status_code=404
            with self.assertRaises(HTTPException) as expired:provider.check(sid,number,'222222')
            self.assertEqual(expired.exception.detail,'otp_expired')

    def test_firebase_listing_sms(self):
        app = FastAPI()
        app.state.findzia_accounts = Accounts()
        env = {'FINDZIA_FIREBASE_PROJECT_ID':'fixture-project', 'FINDZIA_FIREBASE_WEB_API_KEY':'fixture-web-key'}
        with patch.dict(os.environ, env):
            store = install_listings(app, {'kw':'KWD', 'cn':'CNY'}, {}, yes, self.db.path, sender=FirebasePhone())
        store.initialize()
        client = TestClient(app)
        headers = {'Origin':'https://findzia.com', 'Authorization':'Bearer owner'}
        channel = client.get('/api/listings/phone/channel').json()
        self.assertEqual(channel['countries'], ['KW'])
        self.assertEqual(channel['firebase']['projectId'], 'fixture-project')
        request = {'phone':'60000009', 'country':'KW', 'sms_consent':'listing-firebase-sms-v1'}
        def submit(path, data):
            return client.post('/api/listings/' + path, json=data, headers=headers)
        with patch('findzia_firebase_phone.requests.post') as google:
            self.assertEqual(submit('phone/request', request).json()['detail'], 'otp_captcha')
            google.assert_not_called()
            google.return_value = Mock(status_code=200)
            google.return_value.json.return_value = {'sessionInfo':'example-session'}
            pending = submit('phone/request', {**request, 'captcha':'fixture-captcha'}).json()
            self.assertEqual(google.call_args.kwargs['json'], {'recaptchaToken':'fixture-captcha', 'phoneNumber':'+96560000009'})
            self.assertNotIn('example-session', str(pending))
            confirmation = {**request, 'challenge':pending['challenge'], 'code':'123456'}
            google.return_value.json.return_value = {'localId':'uid', 'idToken':'token', 'phoneNumber':'+96560000008'}
            self.assertEqual(submit('phone/confirm', confirmation).json()['detail'], 'otp_invalid')
            google.return_value.json.return_value['phoneNumber'] = '+96560000009'
            self.assertTrue(submit('phone/confirm', confirmation).json()['verified'])
            self.assertEqual(google.call_args.kwargs['json'], {'sessionInfo':'example-session', 'code':'123456'})
            self.assertEqual(submit('phone/confirm', confirmation).json()['detail'], 'otp_expired')
            self.assertTrue(submit('phone/request', request).json()['verified'])
        self.assertEqual(client.post('/api/listings', json=product(country='CN'), headers=headers).json()['detail'], 'market')
        self.assertEqual(client.post('/api/listings', json=product(phone='+8613123456789'), headers=headers).json()['detail'], 'otp_country')

    def test_browser_firebase_delivery_and_code_confirmation(self):
        app = FastAPI()
        app.state.findzia_accounts = Accounts()
        env = {'FINDZIA_FIREBASE_PROJECT_ID':'fixture', 'FINDZIA_FIREBASE_WEB_API_KEY':'fixture-key'}
        with patch.dict(os.environ, env):
            store = install_listings(app, {'kw':'KWD'}, {}, yes, self.db.path, sender=FirebasePhone())
        store.initialize()
        client = TestClient(app)
        self.assertTrue(client.get('/api/listings/phone/channel').json()['browser_delivery'])
        def submit(path, data, owner='owner'):
            headers = {'Origin':'https://findzia.com', 'Authorization':'Bearer ' + owner}
            return client.post('/api/listings/phone/' + path, json=data, headers=headers).json()
        data = {'phone':'+965 6000 0009', 'country':'KW', 'sms_consent':'listing-firebase-sms-v1', 'browser_delivery':True}
        with patch('findzia_firebase_phone.requests.post') as google:
            pending = submit('request', data)
            self.assertEqual(pending['phone'], '+96560000009')
            self.assertFalse(pending['visible_captcha'])
            self.assertFalse(pending['verified'])
            self.assertEqual(submit('request', data)['detail'], 'otp_wait')
            confirmation = {**data, 'challenge':pending['challenge'], 'code':'123456'}
            self.assertEqual(submit('confirm', confirmation)['detail'], 'otp_invalid')
            confirmation['verification_id'] = 'browser-session'
            self.assertEqual(submit('confirm', confirmation, 'second')['detail'], 'otp_expired')
            submit('delivery-failed', {'challenge':pending['challenge'], 'reason':'captcha-check-failed'}, 'second')
            google.assert_not_called()
            google.return_value = Mock(status_code=400)
            google.return_value.json.return_value = {'error':{'message':'INVALID_CODE: details'}}
            self.assertEqual(submit('confirm', confirmation)['detail'], 'otp_invalid')
            google.return_value = Mock(status_code=200)
            info = {'phoneNumber':'+96560000008', 'localId':'fixture', 'idToken':'fixture'}
            google.return_value.json.return_value = info
            self.assertEqual(submit('confirm', confirmation)['detail'], 'otp_invalid')
            info['phoneNumber'] = pending['phone']
            self.assertTrue(submit('confirm', confirmation)['verified'])
            self.assertEqual(google.call_args.kwargs['json'], {'code':'123456', 'sessionInfo':'browser-session'})
            self.assertTrue(submit('request', data)['verified'])
            self.assertEqual(submit('confirm', confirmation)['detail'], 'otp_expired')
            other = {**data, 'phone':'+965 6000 0008'}
            pending = submit('request', other, 'second')
            self.assertEqual(submit('confirm', {**confirmation, **other, 'challenge':pending['challenge']}, 'second')['detail'], 'otp_expired')
            with self.assertLogs('findzia_firebase_phone', level='WARNING') as captured:
                submit('delivery-failed', {'challenge':pending['challenge'], 'reason':'private untrusted input'}, 'second')
            self.assertIn('unknown', captured.output[0])
            self.assertNotIn('private', captured.output[0])
            self.assertIn('ref=' + pending['challenge'][-8:].upper(), captured.output[0])
            self.assertEqual(submit('confirm', {**confirmation, **other, 'challenge':pending['challenge'], 'verification_id':'another-session'}, 'second')['detail'], 'otp_expired')
            self.assertEqual(submit('request', other, 'second')['detail'], 'otp_wait')
            later = time.time() + 65
            with patch('findzia_listing_phone.time.time', return_value=later):
                retry = submit('request', other, 'second')
            self.assertTrue(retry['visible_captcha'])
            self.assertFalse(retry['verified'])

    def test_sms_market_coverage_and_out_of_market_destination(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        app=FastAPI()
        app.state.findzia_accounts=Accounts()
        currencies={c.lower():v for c,v in SITE_MARKETS.items()}
        directory=install_listings(app,currencies,{},yes,str(Path(tmp.name)/'market.db'),sender=self.sender)
        directory.initialize()
        with TestClient(app) as client:
            h={'Authorization':'Bearer owner','Origin':'https://findzia.com'}
            channel=client.get('/api/listings/phone/channel').json()
            self.assertEqual(channel,{'channel':'sms','available':True,'countries':[c for c in SITE_MARKETS if c != 'CN']})
            for market in SITE_MARKETS:
                phone=phonenumbers.example_number_for_type(market, phonenumbers.PhoneNumberType.MOBILE)
                international=phonenumbers.format_number(phone,phonenumbers.PhoneNumberFormat.E164)
                with self.subTest(market=market):
                    res=client.post('/api/listings/phone/request',headers=h,json={'country':market,'phone':international,'sms_consent':'listing-sms-v1'})
                    if market == 'CN':
                        self.assertEqual(res.status_code,422)
                        continue
                    self.assertEqual(res.status_code,200,res.text)
                    challenge=res.json()['challenge']
                    res=client.post('/api/listings/phone/confirm',headers=h,json={'country':market,
                                    'phone':international,'challenge':challenge,'code':self.sender.calls[-1][1]})
                    self.assertTrue(res.json()['verified'])
                # Reset only the isolated fixture's rate history between markets.
                with closing(directory.connect()) as db,db:
                    db.execute('DELETE FROM listing_phone_checks')
            with closing(directory.connect()) as db:
                evidence=db.execute('SELECT count(*),min(notice) FROM listing_sms_consent').fetchone()
                self.assertEqual(tuple(evidence),(len(SITE_MARKETS)-1,'listing-sms-v1'))
            sent=len(self.sender.calls)
            for unlisted in ('NZ','JM','CN'):
                number=phonenumbers.example_number_for_type(unlisted, phonenumbers.PhoneNumberType.MOBILE)
                formatted=phonenumbers.format_number(number,phonenumbers.PhoneNumberFormat.E164)
                res=client.post('/api/listings/phone/request',headers=h,json={'country':'US','phone':formatted,'sms_consent':'listing-sms-v1'})
                self.assertEqual(res.json()['detail'],'otp_country')
            self.assertEqual(len(self.sender.calls),sent)

    def test_cross_account_reused_provider_sid_and_resend(self):
        phone='+96560000006'
        first=self.checks.request('one',phone,'ar')
        code=self.sender.calls[-1][1]
        with patch('findzia_listing_phone.time.time',return_value=time.time()+65):
            with self.assertRaises(HTTPException) as limited:self.checks.request('two',phone,'en')
            self.assertEqual(limited.exception.detail,'otp_limit')
            second=self.checks.request('one',phone,'ar')
            with self.assertRaises(HTTPException):self.checks.confirm('one',phone,first['challenge'],code)
            self.checks.confirm('one',phone,second['challenge'],self.sender.calls[-1][1])
        with closing(self.db.connect()) as db:
            sid=db.execute('SELECT provider_sid FROM listing_phone_checks WHERE id=?',(second['challenge'],)).fetchone()[0]
        with patch('findzia_listing_phone.time.time',return_value=time.time()+900),patch.object(self.sender,'start',return_value=sid):
            with self.assertRaises(HTTPException) as reused:self.checks.request('two',phone,'en')
        self.assertEqual(reused.exception.detail,'otp_limit')

    def test_verification_survives_transition_from_previous_release(self):
        now=int(time.time())
        key='e'*32
        phone='+96560000007'
        code='837292'
        digest=hmac.new(b'test-only',f'findzia-listing-phone:{key}:{code}'.encode(),hashlib.sha256).hexdigest()
        with closing(self.db.connect()) as db,db:
            db.execute('INSERT INTO listing_phone_checks(id,owner,phone,created,digest,sent) VALUES(?,?,?,?,?,1)',
                       (key,'older',phone,now,digest))
        self.assertTrue(self.checks.confirm('older',phone,key,code)['verified'])
        with self.assertRaises(HTTPException):self.checks.confirm('older',phone,key,code)
        self.sender.ready=False
        self.assertTrue(self.checks.request('older',phone,'ar')['verified'])
        with self.assertRaises(HTTPException):self.checks.request('new',phone,'ar')

    def test_service_draft_uses_work_photo_only_and_shares_limits(self):
        app = FastAPI()
        app.state.findzia_accounts = Accounts()
        writer = Mock()
        directory = install_listings(app, {'kw':'KWD'}, {}, yes, self.db.path, writer=writer,
            service_writer=lambda image, lang: draft_service(image, lang, key='fixture', model='test'))
        directory.initialize()
        client = TestClient(app)
        path = '/api/listings/service-draft'
        data = {'photo':jpeg(), 'language':'ar', 'phone':'private-number', 'title':'private-name'}
        guest = {'Origin':'https://findzia.com'}
        self.assertEqual(client.post(path, json=data).status_code, 403)
        self.assertEqual(client.post(path, json={'photo':'bad'}, headers=guest).status_code, 422)
        with patch('findzia_listing_review.generate') as generate:
            generate.return_value = {'usable':True, 'description':'تركيب الأبواب الخشبية', 'title':'fake'}
            result = client.post(path, json=data, headers=guest).json()
            self.assertEqual(result, {'suggestion':{'description':'تركيب الأبواب الخشبية'}})
            parts = generate.call_args.args[0]
            self.assertEqual(parts[0], {'text':'Write in Arabic.'})
            self.assertNotIn('private-', str(parts))
            self.assertEqual(parts[1]['inlineData']['mimeType'], 'image/jpeg')
            self.assertEqual(client.post('/api/listings/product-draft', json=data, headers=guest).status_code, 429)
            generate.return_value = {'usable':False, 'description':'unsupported'}
            self.assertIsNone(draft_service(jpeg(), 'en', key='fixture', model='test'))
        writer.assert_not_called()

    def test_photo_writer_contract(self):
        response=Mock()
        with patch('findzia_listing_review.requests.post',return_value=response) as post:
            suggestion={'usable':True,'title':'Red chair','description':'A chair with a curved back.','keywords':['red chair','seat']}
            response.json.return_value={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(suggestion)}]}}]}
            got=draft_product(jpeg(),'en',key='fixture',model='gemini-2.5-flash')
            self.assertEqual(got['title'],'Red chair')
            data=post.call_args.kwargs['json']
            self.assertEqual(data['contents'][0]['parts'][1]['inlineData']['mimeType'],'image/jpeg')
            self.assertNotIn('price',data['generationConfig']['responseSchema']['properties'])
            response.json.return_value={'promptFeedback':{'blockReason':'SAFETY'}}
            self.assertIsNone(draft_product(jpeg(),'en',key='fixture',model='test'))

    def test_service_review_without_price_or_photo(self):
        ad = product(kind='service', title='معلم سيراميك', description='تركيب السيراميك وتبديل البلاط')
        del ad['price'], ad['photo']
        key = self.db.submit('alice', local(ad))['id']
        approved = dict(decision='approve', reason='clear', confidence=.96,
                        terms=['تركيب سيراميك', 'tile installation'], areas=['Salmiya'])
        with patch('findzia_listing_review.generate', return_value=approved) as generate:
            self.db.review_one(lambda row: review(row, key='fixture', model='test'))
        parts, policy, *_ = generate.call_args.args
        self.assertEqual(len(parts), 1)
        fields = json.loads(parts[0]['text'])
        self.assertEqual(fields['kind'], 'service')
        self.assertEqual(fields['description'], ad['description'])
        self.assertNotIn('price', fields)
        self.assertNotIn('currency', fields)
        self.assertIn('Neither a price nor a photo is required', policy)
        self.assertEqual(self.db.owned('alice', key)['state'], 'approved')

    def test_multimodal_contract_and_fail_closed_responses(self):
        good={'decision':'approve','reason':'clear','confidence':.97,'terms':['chair','كرسي'],'areas':[]}
        self.assertEqual(verdict(good)[0],'approved')
        self.assertEqual(verdict({**good,'confidence':.7})[0],'changes')
        for data in ({}, {**good,'decision':'allow'}, {**good,'reason':'fraud'}, {**good,'terms':[]}):
            with self.assertRaises(ValueError):verdict(data)
        response=Mock()
        ad=local(product())
        with patch('findzia_listing_review.requests.post',return_value=response) as post:
            response.json.return_value={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(good)}]}}]}
            self.assertEqual(review(ad,key='fixture',model='gemini-2.5-flash')[0],'approved')
            body=post.call_args.kwargs['json']
            fields = json.loads(body['contents'][0]['parts'][0]['text'])
            self.assertEqual((fields['price'], fields['currency']), ('12.500', 'KWD'))
            self.assertEqual(body['contents'][0]['parts'][1]['inlineData']['mimeType'],'image/jpeg')
            self.assertNotIn(ad['phone'],body['contents'][0]['parts'][0]['text'])
            response.json.return_value={'promptFeedback':{'blockReason':'SAFETY'}}
            self.assertEqual(review(ad,key='fixture',model='test')[0],'rejected')
            response.json.return_value={'candidates':[{'finishReason':'MAX_TOKENS'}]}
            with self.assertRaises(ValueError):review(ad,key='fixture',model='test')
