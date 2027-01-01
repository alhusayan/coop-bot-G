"""Exercise discovery across families without merchant traffic, credentials or price caching."""
import json
import unittest
from unittest.mock import patch
from decimal import Decimal
from findzia_choice import ChoiceEngine
import findzia_price_native as native
import findzia_price_lab as lab
import findzia_price_hybrid as hybrid
import findzia_price_local as local
import findzia_price_electronics as shops

TERM='JBL Tune 720BT Wireless Over-Ear Headphones'
ITEM=dict(url='https://www.eureka.com.kw/products/details/123456',stock='In stock',
          title=TERM+' Black',cart=True,price='11.950 KD')


class Native(unittest.TestCase):
    def test_model_planner(self):
        for term,key in [(TERM,'720bt'), ('Tune 720 BT','720bt'),('Samsung Galaxy S25 Ultra 512GB','galaxy s25 ultra'),
             ('Apple iPad Pro M5 13-inch 256GB Wi-Fi + Cellular','ipad pro m5'),
             ('Huawei MatePad Mini 8.8 inch 256GB 8GB RAM WiFi','matepad mini'),
             ('iPhone 18 Pro Max 256GB','iphone 18 pro max'),('LG OLED65C46LA TV','oled65c46la'),
             ('Used iPhone 18 Pro Max 256GB',''),('call 99999999','')]:
            self.assertEqual(native.keyword(term),key)

    def test_cart_and_stock(self):
        self.assertTrue(hybrid.confirmed(native.parse_eureka(ITEM)))
        for changes in [dict(cart=False),dict(stock=''),dict(price='1 KD/month'),dict(price='11 KD 15 KD'),
                        dict(price='11.950 USD'),dict(url='https://example.com/products/details/123456')]:
            self.assertIsNone(native.parse_eureka(dict(ITEM,**changes)))
        self.assertTrue(native.parse_eureka(dict(ITEM,stock='Out of stock'))['unavailable'])

    def test_multiple_colours(self):
        for title in ['JBL Tune 720 BT Black','JBL Tune 720BT Blue']:
            self.assertTrue(hybrid.same_variant(TERM,dict(raw_title=title)))
        for title in ['JBL Tune 520BT Black','Ear pads for JBL Tune 720BT','JBL Tune 720BTX','Used JBL Tune 720BT']:
            self.assertFalse(hybrid.same_variant(TERM,dict(raw_title=title)))
        self.assertFalse(hybrid.same_variant(TERM+' Blue',dict(raw_title=ITEM['title'])))
        self.assertFalse(hybrid.same_variant('Huawei MatePad Mini 256GB WiFi',
                           dict(raw_title='Huawei MatePad Mini 256GB 5G WiFi')))

    def test_source_expansion(self):
        links=['https://wibi.com.kw/products/jbl-720bt-'+s for s in ['blue','black']]
        sources=links+['https://wibi.com.kw/products/jbl-520bt','https://unknown.invalid/products/jbl-720bt']
        data=dict(status='completed',output=[dict(type='web_search_call',action=dict(sources=[dict(url=u) for u in sources])),
            dict(type='message',content=[dict(type='output_text',text=json.dumps(dict(urls=links[:1])))])])
        self.assertEqual(hybrid.response_links(data,TERM),links)
        self.assertEqual(hybrid.response_links(data),links[:1])

    def test_catalog_is_only_a_lead(self):
        def fetch(url,**kwargs):
            data=[dict(title=TERM+' '+color,handle='jbl-720bt-'+color,price=1) for color in ('blue','black')]
            data.append(dict(title=TERM,handle='../bad'))
            return dict(url=url,status=200,text=json.dumps(dict(resources=dict(results=dict(products=data)))))
        services=dict(_web_merchant_document=fetch)
        expected=['https://wibi.com.kw/products/jbl-720bt-'+s for s in ['blue','black']]
        self.assertEqual(native.links(services,'wibi.com.kw','720bt',TERM),expected)
        self.assertFalse(native.links(services,'example.org','720bt',TERM))

    def test_rank_without_paid_discovery(self):
        local._JOBS.clear()
        jarir=shops.quote('https://www.jarir.com/kw-en/jbl-headphones-123456.html',TERM+' Blue','',Decimal('13'))
        services=dict(app=True,BeautifulSoup=True,_web_merchant_document=lambda *a,**kw:{},
          _fz_eval_money=lambda r:dict(amount=r['price_amount'],currency='KWD',kind='exact'),
          _refine_ai=lambda prompt,data,**kw:dict(status='ready',model='Tune 720BT',ids=[x['id'] for x in data['offers']]))
        with patch.dict('os.environ',FZ_PRICE_OPENAI_KEY=''),patch.object(native,'render',return_value=[native.parse_eureka(ITEM)]), \
             patch.object(local,'supplement',return_value=[jarir]),patch.object(lab.marketplace,'approved',return_value=[]):
            result=lab.ranked(ChoiceEngine(services),dict(query=TERM,offer_tokens=[]))
        self.assertEqual([o['item_kwd'] for o in result['offers']],[11.95,13])
        local._JOBS.clear()

    def test_exact_title_can_recover_an_omitted_id(self):
        q='Huawei MatePad Mini 8.8 inch 256GB 8GB RAM WiFi'
        title='Huawei MatePad Mini, 8GB, 256GB, Wi-Fi, 8.8” – Black'
        row=shops.quote('https://a1store-kw.com/product/test-tablet/',title,'',Decimal('99.900'))
        candidate=dict(row=row,money={'amount':99.9},id=0,token=None)
        self.assertEqual(lab.restore_retail_ids(dict(status='ready',model='MatePad Mini',ids=[]),q,[candidate])['ids'],[0])
        for bad in [title+' + Bundle',title+' Open box',title+' Protector',title.replace('Wi-Fi','5G'),
                    title.replace('256GB','128GB'),title.replace('8GB','6GB'),title.replace('8.8','11.5')]:
            self.assertFalse(lab.retail_identity(q,dict(candidate,row=dict(row,raw_title=bad))))
        self.assertFalse(lab.retail_identity(q,dict(candidate,row=dict(row,in_stock=False))))

    def test_phone_region_and_capacity(self):
        title='Apple iPhone 18 Pro Max - 256GB / Black / 5G / 6.9" / US Version'
        row=shops.quote('https://wibi.com.kw/products/sample-phone',title,'',Decimal('414.900'))
        item=dict(row=row,money={'amount':414.9},id=0,token=None)
        self.assertTrue(lab.retail_identity('iPhone 18 Pro Max 256GB',item))
        for q in ['iPhone 18 Pro Max 512GB','iPhone 18 Pro Max 256GB Silver',
                  'iPhone 18 Pro Max 256GB Middle East Version','iPhone 18 Pro 256GB']:
            self.assertFalse(lab.retail_identity(q,item))

    def test_completed_searches_cannot_starve_a_new_batch(self):
        from concurrent.futures import Future
        local._JOBS.clear()
        try:
            for i in range(96):
                f=Future()
                f.set_result([i])
                local._JOBS[i]=(float('inf'),f)
            self.assertEqual(local.schedule('new',lambda:42).result(),42)
            self.assertLessEqual(len(local._JOBS),96)
            self.assertEqual(local.schedule('empty',lambda:[]).result(),[])
            self.assertEqual(local.schedule('empty',lambda:[1]).result(),[1])
        finally:
            local._JOBS.clear()
