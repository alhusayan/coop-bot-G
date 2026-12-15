import tempfile
import unittest
from pathlib import Path
from fastapi import FastAPI
from fastapi.testclient import TestClient
from findzia_merchant_catalog import replace_feed
from findzia_free_shopping import install_free_shopping


class Store:
    ready = True
    def find(self, kind, country, query):
        if query != 'sofa': return []
        return [dict(id='a'*32,title='Sofa',price='20',currency='KWD',country='kw',kind='product')]


class V2Tests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        self.db=Path(tmp.name)/'db';feed=Path(tmp.name)/'feed.csv'
        feed.write_text('id,title,merchant,price,link,image_link\n1,Blue sofa,Test only,25 KWD,https://example.com/p,https://example.com/p.jpg\n')
        replace_feed(self.db,feed,source='fixture',market='KW',ttl_hours=1,authorized=True)
        self.store=Store();app=FastAPI();install_free_shopping(app,self.store,{'KW':'KWD','US':'USD'},catalog_path=self.db);self.client=TestClient(app)
    def post(self, version='', query='sofa', **extra):
        return self.client.post('/api/free-shopping'+version,json=dict(query=query,country='KW',**extra))
    def test_old_contract(self):
        self.assertEqual(self.post().json(),{'ok':True,'items':[dict(id='a'*32,title='Sofa',price='20',currency='KWD')]})
    def test_v2(self):
        items=self.post('/v2').json()['items'];self.assertEqual(len(items),2);self.assertEqual(items[0]['kind'],'merchant');self.assertEqual(items[1]['id'],'a'*32)
    def test_empty_and_no_extra_payload(self):
        self.assertEqual(self.post('/v2','not found').json()['items'],[])
        self.assertEqual(self.post('/v2',image='bad').status_code,400)
    def test_listing_unavailable(self):
        self.store.ready=False
        self.assertEqual(self.post().status_code,503)
        self.assertEqual(len(self.post('/v2').json()['items']),1)

if __name__=='__main__':unittest.main()
