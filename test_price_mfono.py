import unittest
from unittest.mock import patch
from bs4 import BeautifulSoup
import findzia_price_mfono as mf
import findzia_price_local as local
import findzia_price_hybrid as hybrid
import findzia_price_electronics as shops

URL='https://mfono.com/product/tcl-55-4k144hz-mini-led-google-tv-55c6k-black/'
CAT='https://mfono.com/product-category/tv-screen/'
TERM='TCL 55C6K'
TITLE='TCL 55” 4K,144Hz, Mini LED Google TV, 55C6K – Black'
BOX=dict(url=URL,heads=1,sku='551260',title=TITLE,cart=True,option=False,sold=False,prices=['د.ك 196.900'])
COPY=TITLE+'. د.ك 196.900. SKU: 551260. Add to cart'


class MobileReader(unittest.TestCase):
    def test_live_currency_and_link(self):
        self.assertTrue(shops.direct(URL))
        self.assertTrue(shops.direct(URL.replace('mfono','ar.mfono')))
        for price in ('KD 196.900','196.900 KWD','د.ك\u200f ١٩٦٫٩٠٠'):
            row=mf.parse(dict(BOX,prices=[price]))
            self.assertTrue(hybrid.confirmed(row))
            self.assertEqual(row['price_amount'],196.9)
            self.assertEqual(row['store'],'Mufaddal Fono')
            self.assertTrue(hybrid.same_variant(TERM,row))

    def test_exclusions(self):
        for changes in [dict(cart=False),dict(heads=2),dict(option=True),dict(prices=['KD 200','KD 180']),
                dict(prices=['KD 8 / month']),dict(prices=['196.900']),dict(prices=['196.900 USD']),
                dict(url=URL+'?size=65'),dict(url=URL.replace('mfono.com','mfono.com.attacker.org')),
                dict(title=TITLE+' Open box')]:
            self.assertIsNone(mf.parse(dict(BOX,**changes)))
        self.assertTrue(mf.parse(dict(BOX,sold=True))['unavailable'])

    def test_page_must_bind_to_request(self):
        with patch('findzia_price_native.render',return_value=[mf.parse(BOX)]) as render:
            self.assertIsNone(mf.mobile(CAT))
            render.assert_not_called()
            self.assertIsNone(mf.mobile(URL.replace('55c6k','65c6k')))
            self.assertEqual(hybrid.verify({},URL)['url'],URL)

    def test_no_mobile_proof_no_fake_quote(self):
        with patch('findzia_price_native.render',return_value=[]):
            services=dict(BeautifulSoup=BeautifulSoup,_web_merchant_document=lambda *a,**kw:dict(status=403))
            self.assertIsNone(hybrid.verify(services,URL))

    def test_bound_card_only(self):
        self.assertEqual(mf.observation(dict(link=CAT,snippet=COPY),TERM),(CAT,196.9))
        for bad in [COPY.replace('55C6K','55C7L'),COPY.replace('Black','Black ... Another TV'),
                    COPY.replace('SKU:','New item:'),COPY.replace('Black','Black Out of stock'),
                    COPY.replace('Black','Black replacement remote'),COPY.replace('د.ك','USD')]:
            self.assertIsNone(mf.observation(dict(link=CAT,snippet=bad),TERM))
        self.assertIsNone(mf.observation(dict(link=CAT,snippet=COPY),TERM+' Blue'))

    def test_isolation(self):
        result=dict(offers=[dict(url='https://www.xcite.com/another/p',item_kwd=200)])
        mf.attach(result,[(CAT,196.9)],set())
        self.assertEqual(len(result['offers']),1)
        self.assertEqual(result['leads'][0]['advertised_kwd'],196.9)
        mf.attach(result,[(URL,205)],set())
        self.assertFalse(result['leads'])
        mf.attach(result,[(CAT,196.9)],{URL})
        self.assertFalse(result['leads'])
        result['offers'].append(dict(url=URL,item_kwd=205))
        mf.attach(result,[(CAT,196.9)],set())
        self.assertFalse(result['leads'])

    def test_sku_discovery_when_currency_query_is_clipped(self):
        def search(method,params,timeout,purpose):
            calls.append(params['q'])
            snippet=COPY if '"SKU"' in params['q'] else TITLE+'...'
            return {'organic':[dict(link=CAT,snippet=snippet)]}
        calls=[]
        services=dict(SERPER_API_KEY=True,_serper_json=search)
        self.assertEqual(mf.discover(services,TERM,'55c6k'),[(CAT,196.9)])
        self.assertEqual(len(calls),2)
