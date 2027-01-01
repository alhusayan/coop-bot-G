import os
import json
import time
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import Mock, patch

from bs4 import BeautifulSoup
import findzia_price_local as local
import findzia_price_hybrid as hybrid
import findzia_price_lab as lab
from findzia_choice import ChoiceEngine

TERM = 'Startec Built-In Hood 90cm IT0290F23D2W4'
LINK = 'https://shrwaa.com/en/startec-stainless-steel-built-in-hood-90cm-it0290f23d2w4'
HTML = """<div>SKU: IT0290F23D2W4</div><strong>In stock</strong>
<h1>Startec Stainless Steel Built-In Hood 90cm - IT0290F23D2W4</h1>
<div>210.900 KD</div><b>99.900 KD</b>53%
<div>Save 4.995 KD with KNET</div>5% instant discount when paying with KNET
<div>Split your purchases easily</div>24.975 KD /month
<button class="add-to-cart-button">Add to cart</button>Related products 1.900 KD"""


def model_reply(link=LINK):
    return {'status':'completed','output':[
        {'type':'web_search_call','action':{'sources':[{'url':LINK}]}},
        {'type':'message','content':[{'type':'output_text','text':json.dumps(
            {'urls':[link], 'price':1, 'in_stock':True})}]}]}


class HybridTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env=patch.dict(os.environ,FZ_PRICE_OPENAI_KEY='dummy',RAILWAY_VOLUME_MOUNT_PATH=tmp.name,FZ_PRICE_DAILY_CALLS='2')
        env.start()
        self.addCleanup(env.stop)
        local._JOBS.clear()
        hybrid._FLIGHTS.clear()
        hybrid._PAUSE=0
        self.html=HTML
        self.signed={}
        self.services=dict(BeautifulSoup=BeautifulSoup,
            _web_merchant_document=lambda url,**kw:dict(status=200,url=url,text=self.html),
            _fz_evaluation_row=lambda token:self.signed[token],
            _web_is_direct_product_page_url=lambda url,store:False,
            _fz_eval_money=lambda r:dict(amount=r['price_amount'],currency='KWD',kind='exact'),
            _refine_ai=lambda prompt,data,**kw:dict(status='ready',model='IT0290F23D2W4',
                ids=[x['id'] for x in data['offers']]))
        self.engine=ChoiceEngine(self.services)
        http=patch.object(hybrid.requests,'post',return_value=Mock(status_code=200,json=model_reply))
        self.post=http.start()
        self.addCleanup(http.stop)

    def search(self):
        return lab.ranked(self.engine,dict(query=TERM,offer_tokens=list(self.signed)))

    def box(self,html):
        self.html=html
        return hybrid.shrwaa(self.services,LINK)

    def test_exact_discount_is_ranked_with_label_and_shipping(self):
        a=self.search()['offers'][0]
        self.assertEqual((a['item_kwd'],a['comparison_kwd'],a['regular_kwd'],a['payment_method']),
                         (94.905,94.905,99.9,'KNET'))
        self.assertEqual(a['delivery']['total_kwd'],round(94.905+a['delivery']['fee_kwd'],3))
        self.assertEqual(a['url'],LINK)
        self.search()
        self.post.assert_called_once()
        body=self.post.call_args.kwargs['json']
        self.assertFalse(body['store'])
        self.assertEqual(body['model'],'gpt-5.5')

    def test_unavailable_and_wrong_variant(self):
        self.html=HTML.replace('In stock','Out of stock')
        self.assertEqual(self.search()['offers'],[])
        local._JOBS.clear()
        self.html=HTML.replace('90cm','60cm')
        self.assertEqual(self.search()['offers'],[])

    def test_no_cart_and_untrusted_conditional_discount(self):
        self.assertIsNone(self.box(HTML.replace('Add to cart','Notify later')))
        for bad in ('Save 4.993 KD with KNET','Save 4.995 KD with KNET minimum 200 KD',
                    'Save 4.995 KD with KNET coupon','KNET accepted'):
            self.assertNotIn('knet_kwd',self.box(HTML.replace('Save 4.995 KD with KNET',bad)))

    def test_arabic(self):
        html=HTML.replace('Save 4.995 KD with KNET','وفر ٤.٩٩٥ د.ك مع KNET').replace(
          '5% instant discount when paying with KNET','خصم 5% فوري عند الدفع عبر KNET').replace(
          'Add to cart','أضف إلى السلة').replace('In stock','متوفر')
        self.assertEqual(self.box(html)['knet_kwd'],94.905)

    def test_unsupported_sources_and_query(self):
        self.assertEqual(hybrid.response_links(model_reply('https://example.org/other')),[])
        self.assertEqual(hybrid.response_links(model_reply(LINK+'?utm_source=openai')),[LINK])
        for bad in ('http://shrwaa.com/en/a-b','https://shrwaa.com.example.org/en/a-b',
                    'https://example.com/products/a','https://shrwaa.com/en/brand','https://shrwaa.com/en/a-b?url=x'):
            self.assertFalse(hybrid.retailer(self.services,bad))
        for query in ('iPhone','iPhone 17','phone 99999999','https://example.org/123','Used iPhone 17 256GB'):
            self.assertFalse(hybrid.query_for(query,[],False))

    def test_limit_and_failure(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sum(pool.map(lambda x:hybrid.reserve(), range(6))),2)
        self.assertEqual(self.search()['offers'],[])
        self.post.assert_not_called()

    def test_specific_model_runs_even_with_two_stores(self):
        a=self.box(HTML)
        b=dict(a,url='https://wibi.com.kw/products/hood',price_source_url='https://wibi.com.kw/products/hood')
        hybrid.supplement(self.engine,'Startec Built-In Hood',[a,b],False,set(),time.monotonic()+10)
        self.post.assert_not_called()
        hybrid.begin(self.engine,TERM,[a,b],False)
        hybrid.supplement(self.engine,TERM,[a,b],False,set(),time.monotonic()+10)
        self.post.assert_called_once()
        hybrid.supplement(self.engine,TERM,[a,a,dict(b,in_stock=False)],False,set(),time.monotonic()+10)
        self.post.assert_called_once()

    def test_original_offer_survives_quota_error(self):
        self.post.return_value=Mock(status_code=429)
        self.services['_web_is_direct_product_page_url']=lambda u,s:True
        url='https://www.xcite.com/startec-test/p'
        self.signed['valid']=dict(self.box(HTML),url=url,price_source_url=url,store='Xcite')
        winner=self.search()['offers'][0]
        self.assertEqual((winner['store'],winner['item_kwd']),('Xcite',99.9))
        self.assertNotIn('payment_method',winner)
        self.assertTrue(hybrid._PAUSE>time.monotonic())

    def test_unconfirmed_cannot_beat_real_offer(self):
        a=self.box(HTML)
        b=dict(a,in_stock=None,price_amount=1.0)
        items=[dict(row=r,money=self.engine.money(r,'kw'),evidence=TERM) for r in (a,b)]
        result=lab.price_group(items,TERM,{})
        self.assertEqual(result['offers'][0]['item_kwd'],94.905)

    def test_woo_merchant_discount_only_on_single_product(self):
        url='https://www.alfuhod.com/product/startec-test'
        self.html="""<div class="summary"><h1 class="product_title">Startec Hood</h1>
          <p class="price"><span class="woocommerce-Price-amount">99.900 KWD</span></p>
          Save 4.995 KD with KNET. 5% instant discount when paying with KNET
          <form class="cart"><button class="single_add_to_cart_button">Buy</button></form></div>"""
        row=local.woo_product(self.services,url)
        self.assertEqual(row['knet_kwd'],94.905)
        self.html=self.html.replace('Save','first order only. Save')
        self.assertNotIn('knet_kwd',local.woo_product(self.services,url))
        self.html=self.html.replace('first order only.', '<div class="related"></div>')
        self.assertNotIn('knet_kwd',local.woo_product(self.services,url))

    def test_no_model_mismatch_or_stock_conflict(self):
        for term, bad in [('Samsung Galaxy S25 256GB','Samsung Galaxy S25 Ultra 256GB'),
                          ('iPad Pro M5 13 256GB Cellular','iPad Pro M5 13 256GB Wi-Fi only'),
                          ('iPhone 18 Pro Max 256GB','iPhone 18 Pro Max 512GB')]:
            self.assertFalse(hybrid.same_variant(term,{'raw_title':bad}))
        self.assertFalse(hybrid.confirmed(dict(self.box(HTML),stock_status='out_of_stock')))
        self.assertNotIn('knet_kwd',self.box(HTML.replace('</button>','</button> minimum 200 KD')))
