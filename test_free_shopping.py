import unittest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from findzia_free_shopping import install_free_shopping


class Store:
    ready = True
    def __init__(self):
        self.calls = []
    def find(self, kind, country, query):
        self.calls.append((kind, country, query))
        if query == 'empty':
            return []
        return [dict(id='a'*32, kind='product', country='kw', title='Blue sofa', price='25.5', currency='KWD', phone='private', owner='private'),
                dict(id='b'*32, kind='service', country='kw', title='Not a product', price='1', currency='KWD'),
                dict(id='c'*32, kind='product', country='us', title='Wrong market', price='5', currency='USD'),
                dict(id='d'*32, kind='product', country='kw', title='Bad price', price='NaN', currency='KWD')]


class FreeShoppingTests(unittest.TestCase):
    def setUp(self):
        self.store = Store()
        app = FastAPI()
        install_free_shopping(app, self.store, {'KW':'KWD', 'US':'USD', 'CN':'CNY'})
        self.client = TestClient(app)
    def post(self, query='blue sofa', country='KW', **extra):
        return self.client.post('/api/free-shopping', json=dict(query=query, country=country, **extra))
    def test_public_fields_only(self):
        r = self.post()
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {'ok': True, 'items':[dict(id='a'*32, title='Blue sofa', price='25.5', currency='KWD')]})
        self.assertEqual(self.store.calls, [('product','kw','blue sofa')])
    def test_empty_has_no_fallback(self):
        self.assertEqual(self.post('empty').json(), {'ok': True, 'items':[]})
        self.assertEqual(len(self.store.calls), 1)
    def test_rejects_images_and_unknown_market(self):
        self.assertEqual(self.post(image='payload').status_code,400)
        self.assertEqual(self.post(country='CN').status_code,400)
        self.assertEqual(self.post(query='a'*181).status_code,400)
        self.assertEqual(self.store.calls,[])
    def test_size_limit(self):
        self.assertEqual(self.post('a'*5000).status_code,413)
    def test_rate_limit(self):
        for _ in range(60): self.assertEqual(self.post().status_code,200)
        self.assertEqual(self.post().status_code,429)
        self.assertEqual(len(self.store.calls),60)
    def test_unavailable(self):
        self.store.ready=False
        self.assertEqual(self.post().status_code,503)
        self.assertEqual(self.store.calls,[])

if __name__ == '__main__': unittest.main()
