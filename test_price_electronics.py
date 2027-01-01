"""Offline Kuwait storefront, live-ranking and four-hour scheduler regression tests."""
import json
import os
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing
from unittest.mock import patch

from bs4 import BeautifulSoup
from findzia_choice import ChoiceEngine
import findzia_price_best as best
import findzia_price_electronics as shops
import findzia_price_hybrid as hybrid
import findzia_price_index as index
import findzia_price_lab as lab
import findzia_price_local as local

URL=best.DIRECTORY['tn-75w84cgu']
TERM='Panasonic 75 inch QLED UHD 4K Google TV TN-75W84CGU'
TITLE='باناسونيك تلفزيون كيو إل إي دي بدقة يو اتش دي 4كيه بنظام جوجل تلفزيون مقاس 75 بوصة - TN-75W84CGU'
BOX="""SKU : TN-75W84CGU | حجم الشاشة: 75 بوصة، نظام التشغيل الذكي: Google R+5.0 100-240 فولت.
د.ك 229.900 د.ك 329.900 30% خصم التسليم في أو قبل: Jan 3, 2027
الكميه متوفره أقساط KWD 11.4 شهرية اشتري الآن أضف إلى السلة ضمان إضافي د.ك 34.485"""
XCITE='https://www.xcite.com/panasonic-75-tv/p'


class Electronics(unittest.TestCase):
    def setUp(self):
        d=tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        env=patch.dict(os.environ,RAILWAY_VOLUME_MOUNT_PATH=d.name,FZ_PRICE_OPENAI_KEY='',FZ_ELECTRONICS_INDEX='1')
        env.start()
        self.addCleanup(env.stop)
        best._pending.clear()
        local._JOBS.clear()
        hybrid._FLIGHTS.clear()
        self.doc='<h1>'+TITLE+'</h1>'+BOX
        self.s=dict(BeautifulSoup=BeautifulSoup,
            _web_merchant_document=lambda u,**kw:dict(text=self.doc if u==URL else '',url=u,status=200),
            _web_is_direct_product_page_url=lambda u,s:False,
            _fz_eval_money=lambda r:dict(amount=r['price_amount'],currency='KWD',kind='exact'),
            _refine_ai=lambda prompt,data,**kw:dict(status='ready',model='TN-75W84CGU',
                ids=[x['id'] for x in data['offers']]))
    def test_best_live_wins_and_rechecks(self):
        engine=ChoiceEngine(self.s)
        p=best.parse(URL,TITLE,BOX)
        other=dict(p,url=XCITE,price_source_url=XCITE,store='Xcite',price_amount=259.9)
        with patch.object(local,'supplement',return_value=[other]):
            def search():
                return lab.ranked(engine,dict(query=TERM,offer_tokens=[]))['offers']
            self.assertEqual([x['item_kwd'] for x in search()],[229.9,259.9])
            self.assertIn(URL,index.matching(TERM))
            self.doc=self.doc.replace('الكميه متوفره','الكميه غير متوفره')
            best._pending.clear()
            local._JOBS.clear()
            self.assertEqual([x['item_kwd'] for x in search()],[259.9])
    def test_best_no_old_price_installments_wrong_sku_or_stock(self):
        for old,new in [('229.900',''),('229.900','11.400'),('TN-75W84CGU','TN-75W84CGX'),
                        ('الكميه متوفره',''),('أضف إلى السلة',''),('30%','75%')]:
            self.assertIsNone(best.parse(URL,TITLE,BOX.replace(old,new)))
        self.assertFalse(best.parse(URL.replace('best.com.kw','best.com.kw.example.org'),TITLE,BOX))
        self.assertTrue(best.parse(URL,TITLE,BOX.replace('الكميه متوفره','غير متوفر'))['unavailable'])
    def test_rendered_catalog_discovery_never_supplies_price(self):
        self.doc='<div id="app"></div>'
        self.s.update(SERPER_API_KEY='test',_serper_json=lambda *a,**k:dict(organic=[
            dict(link='https://best.com.kw/ar/c/televisions',snippet='TN-75W84CGU 2 KD')]))
        with patch.object(best,'_render',side_effect=[{'links':[URL]},
                {'metadata':{'title':TITLE},'text':BOX}]):
            u=best.lookup(self.s,['tn-75w84cgu'])
            self.assertEqual(u,URL)
            self.assertEqual(best.read(self.s,u)['price_amount'],229.9)
    def test_jsonld_one_matching_offer(self):
        def get(**changes):
            offer=dict({'@type':'Offer'},price='229.900',priceCurrency='KWD',
                       availability='https://schema.org/InStock',url=XCITE)
            offer.update(changes)
            data={'@type':'Product','offers':offer,'name':TERM,'sku':'TN-75W84CGU'}
            soup=BeautifulSoup('<script type="application/ld+json">'+json.dumps(data)+
                    '</script><h1>'+TERM+'</h1>KWD 229.900 Add to cart','html.parser')
            return shops.parse(soup,XCITE)
        self.assertEqual(get()['price_amount'],229.9)
        for kw in [dict(price='11.400'),dict(priceCurrency='USD'),dict(url=URL),
                   dict(availability='OutOfStock'),{'@type':'AggregateOffer'}]:
            self.assertIsNone(get(**kw))
    def test_kokonano(self):
        soup=BeautifulSoup('<h1>'+TERM+'</h1>329.900 KWD Brand: Panasonic Product Code: TN-75W84CGU '
                           'Availability: In Stock Split 10.000 KWD Add to Cart','html.parser')
        self.assertEqual(shops.parse(soup,'https://kokonano.com/panasonic-75')['price_amount'],329.9)
    def test_internal_render_host_and_enabled_button(self):
        with patch.dict(os.environ,FZ_BEST_HOST='findzai-best-reader.railway.internal'), patch.object(best.requests.Session,'get') as get:
            get.return_value.status_code=200
            get.return_value.content=b'{}'
            get.return_value.json.return_value={'title':TITLE,'text':BOX,'canBuy':False}
            self.assertEqual(best._render(self.s,URL),{})
            get.return_value.json.return_value={'title':TITLE,'text':BOX,'canBuy':True}
            self.assertEqual(best._render(self.s,URL)['text'],BOX)
            self.assertEqual(get.call_args.args[0],URL.replace('https://best.com.kw','http://findzai-best-reader.railway.internal:8080'))
            self.assertEqual(best._render(self.s,'https://example.org/'),{})
            self.assertEqual(get.call_count,2)

    def test_lease(self):
        self.assertTrue(index.claim(123456))
        self.assertFalse(index.claim(123456+14399))
        self.assertTrue(index.claim(123456+14400))
    def test_feed_is_link_only(self):
        def fetch(url,**kw):
            return dict(status=200,url=url,text=json.dumps(dict(products=[
                dict(handle='laptop-1',title='Laptop 1',price=1),
                dict(handle='not-electronics',title='Garden tools'),
                dict(handle='../checkout',title='Laptop 2')])))
        items,_=index.feed(dict(_web_merchant_document=fetch),'990store.com',1)
        self.assertEqual(items,[('https://990store.com/products/laptop-1','990store.com','Laptop 1')])
    def test_cycle_no_gpt_and_remove_stale(self):
        with patch.object(index,'MAP_HOSTS',()), patch.object(index,'feed',return_value=([],1)), patch.object(hybrid,'discover') as discover, \
                patch.object(hybrid,'verify',side_effect=lambda s,u:best.parse(u,TITLE,BOX) if u==URL else None):
            index.cycle(self.s,lambda s:None)
            index.cycle(self.s,lambda s:None)
            discover.assert_not_called()
        with closing(index.connection()) as db:
            self.assertEqual(db.execute("SELECT fils FROM item WHERE url=?",(URL,)).fetchone(),(229900,))
        index.save([],{URL})
        with closing(index.connection()) as db:
            self.assertEqual(db.execute("SELECT fils,status FROM item WHERE url=?",(URL,)).fetchone(),(None,'sold'))

    def test_map_stays_on_store_and_excludes_collections(self):
        calls=[]
        def fetch(url,**kw):
            calls.append(url)
            xml='<loc>https://www.xcite.com/sitemap-products.xml</loc><loc>https://other.com/products.xml</loc>'
            if 'products.xml' in url:
                xml='<loc>'+XCITE+'</loc><loc>https://www.xcite.com/category/tv</loc><loc>https://other.com/television/p</loc>'
            return dict(status=200,url=url,text=xml)
        links,page=index.map_links(dict(_web_merchant_document=fetch),'www.xcite.com',1)
        self.assertEqual([u for u,_,_ in links],[XCITE])
        self.assertEqual(len(calls),2)
        self.assertEqual(page,2)

    def test_timeout_then_single_render(self):
        from concurrent.futures import ThreadPoolExecutor
        with patch.dict(self.s,_web_merchant_document=unreachable), patch.object(best,'_render',return_value={
                'metadata':{'title':TITLE},'text':BOX}) as render:
            with ThreadPoolExecutor(max_workers=4) as pool:
                rows=list(pool.map(lambda _:best.read(self.s,URL),range(5)))
            self.assertTrue(all(r['price_amount']==229.9 for r in rows))
            render.assert_called_once()

    def test_resume_unfinished_after_restart(self):
        self.assertTrue(index.claim(int(time.time())))
        with closing(index.connection()) as db,db:
            db.execute("INSERT INTO item VALUES(?,?,?,'',NULL,'new',0,1)",(XCITE,'xcite.com',TERM))
        with patch.object(index,'feed') as feed, patch.object(hybrid,'verify',return_value=None) as verify:
            index.cycle(self.s,lambda _:None,resume=True)
            feed.assert_not_called()
            self.assertTrue(verify.called)


def unreachable(*args,**kwargs):
    raise TimeoutError()
