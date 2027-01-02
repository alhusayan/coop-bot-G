"""Offline price-lab regression checks, without retailer or model requests."""
import unittest

from bs4 import BeautifulSoup
from findzia_choice import ChoiceEngine
import findzia_price_lab as lab
import findzia_price_local as local
import findzia_price_stores as stores

QUERY = 'Apple iPad Pro M5 13-inch 256GB Wi-Fi + Cellular'
WIBI = '''<h1>Apple iPad Pro M5 (2025) / 13" / 256GB / Wi-Fi + Cellular / SPACE BLACK / Standard Glass</h1>
<p>SKU: ME7W4</p><ul><li>Availability: In Stock</li></ul>
<s>KWD 455.000</s><span>KWD 394.900</span> -14%
<h4>Qurain Exclusive Showroom Price</h4>
Grab it for <b>391.9 KD</b> <del>394.9 KD</del> from WiBi Qurain Showroom
<button>Add to cart</button><p>Related products KWD 120.000 Sold out</p>'''
MOBILE = '''<h1>Apple iPad Pro 13-inch M5 Chip, 256GB Wi-Fi + Cellular Standard Glass | Silver</h1>
<span>429.900 KWD</span><s>494.500 KWD</s> -13%
SKU: ME7X4 <span>In stock</span> <button>Add to cart</button>'''


class StoreTest(unittest.TestCase):
    def setUp(self):
        local._JOBS.clear()
        self.black,self.mobile_black,self.silver,self.mobile=stores.leads(QUERY)[0]
        self.pages = {self.black:WIBI, self.mobile:MOBILE,
                      self.silver:WIBI.replace('In Stock','Sold out').replace('ME7W4','ME7X4')}
        self.signed = dict(url=self.mobile,raw_title=QUERY,store='Mobile 2000',country='kw',
            price='449.900 KWD',price_amount=449.9,price_source='page_dom',price_kind='exact',
            currency='KWD',price_verified=True,in_stock=True,market_scope='local',match_type='exact')
        self.queries=[]
        def search(channel,params,*args,**kwargs):
            self.queries.append(params['q'])
            return {}
        self.engine=ChoiceEngine(dict(BeautifulSoup=BeautifulSoup,
            _web_merchant_document=lambda url,**kw:dict(text=self.pages.get(url,''),status=200,url=url),
            _web_is_direct_product_page_url=lambda url,store: '/products/' in url,
            _fz_evaluation_row=lambda token:self.signed,
            _fz_eval_money=lambda r:dict(amount=r['price_amount'],kind=r['price_kind'],currency=r['currency']),
            _refine_ai=lambda prompt,data,**kw:dict(status='ready',model=QUERY,
                ids=[o['id'] for o in data['offers']]),
            SERPER_API_KEY=True,_serper_json=search))

    def result(self,tokens=('initial',)):
        return lab.ranked(self.engine,dict(query=QUERY,offer_tokens=list(tokens)))

    def test_sparse(self):
        result=self.result()
        self.assertEqual([(o['store'],o['item_kwd']) for o in result['offers']],
                         [('WiBi',394.9),('Mobile 2000',429.9)])
        first=result['offers'][0]
        self.assertEqual(first['qurain_kwd'],391.9)
        self.assertEqual(first['delivery']['total_kwd'],396.4)
        self.assertTrue(any('ME7W4' in q and 'ME7X4' in q for q in self.queries))
        self.assertTrue(any('5G' in q for q in self.queries))

    def test_no_initial_offers_and_new_price(self):
        self.pages[self.black]=WIBI.replace('394.900','389.900')
        o=self.result([])['offers'][0]
        self.assertEqual(o['item_kwd'],389.9)
        self.assertNotIn('qurain_kwd',o)

    def test_sold_out_removes_old_price(self):
        self.pages[self.mobile]=MOBILE.replace('In stock','Sold out')
        self.assertEqual([o['url'] for o in self.result()['offers']],[self.black])

    def test_no_wrong_variant_or_other_seller_price(self):
        self.pages[self.black]=WIBI.replace('256GB','512GB').replace('Wi-Fi + Cellular','Wi-Fi Only')
        self.assertEqual([o['url'] for o in self.result()['offers']],[self.mobile])

    def test_missing_stock_cart_and_ambiguous_prices(self):
        for old,new in [('In Stock','Contact us'),('Add to cart','Waitlist'),('455.000','299.000'),
                        ('KWD 394.900','KWD 394.900 monthly'),('SKU: ME7W4','')]:
            self.pages[self.black]=WIBI.replace(old,new)
            self.assertIsNone(stores.buy_box(self.engine.s,self.black))

    def test_other_products(self):
        self.assertFalse(stores.leads(QUERY.replace('13-inch','11-inch'))[0])
        self.assertFalse(stores.leads(QUERY.replace(' + Cellular',''))[0])
        self.assertFalse(stores.leads(QUERY.replace('M5','M4'))[0])
        self.assertFalse(stores.tablet_match(QUERY,'iPad Pro Wi-Fi 256GB'))
        self.assertTrue(stores.tablet_match(QUERY,'iPad Pro 5G'))
        self.assertFalse(stores.product_url('https://wibi.com.kw.example.org/products/a'))
        self.assertFalse(stores.product_url(self.mobile+'?variant=42'))
        other='Sony WH-1000XM6'
        terms=stores.targeted_terms(other,[],False)[1]
        self.assertTrue(any('site:wibi.com.kw/' in q for q in terms))
        self.assertTrue(any('site:mobile2000.com/' in q for q in terms))
        self.assertFalse(stores.targeted_terms(other,[],True)[1])

    def test_same_variant_stock_currency_and_price(self):
        import json
        handle=self.black.split('/')[-1]
        variant=dict(id=321,sku='TEST123',price=12345,available=True)
        item=dict(handle=handle,id=123,title=QUERY,variants=[dict(variant,price='123.450')])
        docs={self.black+'.js':dict(item,variants=[variant]),self.black+'.json':dict(product=item),
              'https://wibi.com.kw/cart.js':{'currency':'KWD'}}
        def fetch(url,**kw):
            return dict(status=200,url=url,text=json.dumps(docs[url]))
        def read():
            return stores.public_variant({'_web_merchant_document':fetch},self.black)
        self.assertEqual(read()['price_amount'],123.45)
        variant.update(price=11111)
        self.assertIsNone(read())
        variant.update(price=12345,id=1234)
        self.assertIsNone(read())
        variant.update(id=321,currency='USD')
        self.assertIsNone(read())
        variant.update(available=False)
        self.assertTrue(read()['unavailable'])

    def test_when_store_is_unreachable(self):
        self.pages.clear()
        self.assertEqual([o['item_kwd'] for o in self.result()['offers']],[449.9])


class RetailRanking(unittest.TestCase):
    model = 'DEEBOT X11 OmniCyclone'

    def item(self,host,amount,**changes):
        row=dict(url='https://'+host+'/products/deebot-x11',store=host,raw_title=self.model,
                 country='kw',market_scope='local',currency='KWD',price_kind='exact',
                 price_amount=amount,price_verified=True,in_stock=True)
        row.update(changes)
        return dict(row=row,evidence=self.model,money=dict(amount=amount,currency=row['currency'],
                    shipping=None,shipping_known=False))

    def compare(self,*items):
        return lab.price_group(list(items),self.model,{'USD':3.2})

    def test_screenshot_wholesale_does_not_compete(self):
        cheap=self.item('m.alibaba.com',.99,country='cn',currency='USD',market_scope='global',store='Alibaba')
        retail=self.item('kuwait.microless.com',420.646)
        data=self.compare(cheap,retail)
        self.assertEqual([o['item_kwd'] for o in data['offers']],[420.646])
        self.assertNotIn('alibaba',str(data).lower())
        self.assertEqual(self.compare(cheap)['status'],'no_price')

    def test_localized_wholesale_and_recovered_offers(self):
        for row in [self.item('seller.alibaba.com',0.309,store='Vendor'),
                    self.item('vendor.test',1,store='علي بابا'),
                    self.item('vendor.test',1,price_source_url='https://www.alibaba.com/product-detail/test'),
                    self.item('vendor.test',1,raw_title=self.model+' Wholesale'),
                    self.item('vendor.test',1,minimum_order_quantity=10)]:
            with self.subTest(row=row):
                self.assertEqual(self.compare(row)['offers'],[])

    def test_global_retail_is_separate_even_in_kwd(self):
        for flags in [dict(market_rank=1),dict(market_country='us'),dict(market_scope='global')]:
            overseas=self.item('retail.test',290,**flags)
            local_offer=self.item('kuwait.microless.com',420.646)
            data=self.compare(overseas,local_offer)
            self.assertEqual([o['item_kwd'] for o in data['offers']],[420.646])
            self.assertEqual([o['item_kwd'] for o in data['international_offers']],[290])
            self.assertTrue(self.compare(overseas)['offers'][0]['international'])


if __name__=='__main__':
    unittest.main()
