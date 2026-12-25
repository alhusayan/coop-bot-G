"""Offline contract tests. No live ads, messages, credits or model calls."""
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from PIL import Image
from fastapi import HTTPException
import findzia_listing_market as market
import findzia_listing_review as review
from findzia_listings import Listings
from findzia_listing_search import merge

def code(path):
    return next(k for k,p in market.CODES.items() if p==path)


class ListingMarketTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Listings(str(Path(temp.name)/'test.sqlite'))
        self.store.initialize()

    def add(self, number, state='queued', country='kw', path='', expires=0, kind='product'):
        img = io.BytesIO()
        Image.effect_noise((96,96), 95).save(img, 'JPEG')
        with self.store.connect() as db:
            db.execute("""INSERT INTO listings(id,owner,fingerprint,kind,country,title,description,area,price,currency,phone,
                whatsapp,photo,state,created,due,market_path,expires_at) VALUES(?, 'test', ?, ?, ?, 'Coca Cola',
                'Glass Bottle','','0.150','KWD','',0,?,?,?,0,?,?)""",
                (f'{number:032x}',str(number),kind,country,img.getvalue(),state,number,path,expires))

    def test_instagram_photo_uses_only_an_approved_category_hint(self):
        path = 'electronics.audio.over'
        result = dict(usable=True, market_code=code(path), title='سماعات رأس فوق الأذن',
                      description='سماعات رأس', keywords=['سماعات'])
        with patch.object(review, 'generate', return_value=result) as generate:
            def draft(hint):
                return review.draft_product('photo', 'ar', key='test', model='test', instagram_hint=hint)
            self.assertEqual(draft('electronics.audio')['market_path'], path)
            parts, policy, *_ = generate.call_args.args
            self.assertIn('Caption category hint: Headphones', parts[0]['text'])
            self.assertIn(review.INSTAGRAM_DRAFT, policy)
            draft('untrusted free text')
            self.assertNotIn('untrusted free text', str(generate.call_args))
            draft(None)
            self.assertNotIn(review.INSTAGRAM_DRAFT, generate.call_args.args[1])
            generate.return_value = {'usable': False}
            self.assertIsNone(draft('electronics.audio'))

    def test_product(self):
        path='grocery.beverages'
        result=dict(usable=True,market_code=code(path),title='Coca Cola',description='Glass Bottle',keywords=['Cola'],
                    section_en='Invented',decision='approve',reason='clear',confidence=.99,terms=['Coca Cola','كولا'],areas=[])
        with patch.object(review,'generate',return_value=result):
            self.assertEqual(review.draft_product('picture','ar',key='test',model='test')['market_path'],path)
            self.add(1)
            self.assertTrue(self.store.review_one(lambda row:review.review(row,key='test',model='test')))
        for term in ('Cola','كولا','بقالة','مشروبات',''):
            rows=self.store.browse('kw',term,branch='grocery',photo_products=True)['items']
            self.assertEqual(len(rows),1,term)
            self.assertEqual(rows[0]['market_path'],path)
            self.assertEqual(rows[0]['department'],'Groceries')
            self.assertEqual(rows[0]['category_ar'],'مشروبات')
        self.assertTrue(self.store.browse('kw',branch=path)['items'])
        self.assertFalse(self.store.browse('kw',branch=path+'.tea-bags')['items'])
        self.assertFalse(self.store.browse('kw',branch='fashion')['items'])
        self.assertFalse(self.store.browse('kw','Pepsi',branch=path)['items'])
        self.assertTrue(self.store.browse('kw','grocery food',photo_products=True)['items'])
        self.assertFalse(review.product_labels({'market_code':'123456789','category_en':'Any'}))
        self.assertFalse(review.product_labels({'market_code':True}))
        with self.assertRaises(HTTPException):
            self.store.browse('kw',branch='grocery.*')

    def test_paging_and_visibility(self):
        path='fashion.eyewear.women.oversized'
        for n in range(25):
            self.add(n,'approved','kw',path)
        self.add(30,'approved','qa',path)
        self.add(31,'withdrawn','kw',path)
        self.add(32,'approved','kw',path,1)
        self.add(33,'queued','kw',path)
        self.add(34,'approved','kw',path,kind='service')
        first=self.store.browse('kw',branch='fashion.eyewear')
        last=self.store.browse('kw',branch='fashion.eyewear',cursor=first['next'])
        self.assertEqual(len(first['items']),24)
        self.assertEqual(len(last['items']),1)
        self.assertEqual([x['created'] for x in first['items']+last['items']],list(range(24,-1,-1)))
        self.assertFalse(self.store.browse('kw',branch='fashion.eyewear.men')['items'])

    def test_existing_ad(self):
        self.add(1,'approved')
        with self.store.connect() as db:
            db.execute("UPDATE listings SET section_en='Food and Beverages',section_ar='الأطعمة والمشروبات',category_en='Beverages',category_ar='مشروبات'")
            db.execute('DROP INDEX listing_branch')
            db.execute('ALTER TABLE listings DROP COLUMN market_path')
        self.store.initialize()
        self.store.initialize()
        self.assertEqual(self.store.browse('kw',branch='grocery.beverages')['items'][0]['created'],1)
        self.assertEqual(len(self.store.find('product','kw','بقالة')),1)

    def test_order(self):
        remote = dict(url='a',market_scope='global')
        local = dict(url='b',market_scope='local')
        ad = dict(url='c',source='findzia_listing')
        second = dict(url='d',market_scope='local')
        self.assertEqual(merge({'results':[remote,local,second]},[ad])['results'],[ad,local,second,remote])
        self.assertEqual(merge({'results':[remote,local]},[])['results'],[local,remote])
