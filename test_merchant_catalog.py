import csv
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from findzia_merchant_catalog import replace_feed, search


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.db=Path(self.temp.name)/'db'; self.feed=Path(self.temp.name)/'feed.csv'
        self.row=dict(id='1',title='Blue sofa',merchant='Test store',price='20.000 KWD',link='https://example.com/p/1',image_link='https://example.com/p/1.jpg',availability='in stock')
    def write(self,rows):
        with self.feed.open('w',newline='') as f:
            w=csv.DictWriter(f,fieldnames=self.row.keys());w.writeheader();w.writerows(rows)
    def load(self,**kwargs):
        args=dict(source='fixture',market='KW',ttl_hours=1,authorized=True,now=10000);args.update(kwargs)
        return replace_feed(self.db,self.feed,**args)
    def test_search_and_arabic(self):
        self.write([self.row]);self.assertEqual(self.load(),1)
        with patch('socket.socket',side_effect=AssertionError('network used')):
            result=search(self.db,'كنب ازرق','KW',now=10001)
        self.assertEqual(len(result),1);self.assertEqual(result[0]['price'],'20.000')
        self.assertEqual(result[0]['kind'],'merchant')
        self.assertEqual(search(self.db,'red sofa','KW',now=10001),[])
    def test_market_expiry_and_missing(self):
        self.assertEqual(search(self.db,'sofa','KW',now=10001),[])
        self.write([self.row]);self.load()
        self.assertEqual(search(self.db,'sofa','US',now=10001),[])
        self.assertEqual(search(self.db,'sofa','KW',now=13600),[])
    def test_atomic_replace(self):
        self.write([self.row]);self.load()
        self.write([dict(self.row,title='Red chair',price='10 KWD')]);self.load()
        self.assertEqual(search(self.db,'sofa','KW',now=10001),[])
        self.assertEqual(len(search(self.db,'chair','KW',now=10001)),1)
    def test_bad_data_keeps_previous(self):
        self.write([self.row]);self.load()
        for changes in [dict(price='NaN KWD'),dict(price='20 USD'),dict(link='http://example.com'),dict(image_link='https://127.0.0.1/x'),dict(availability='out of stock')]:
            self.write([dict(self.row,**changes)])
            with self.assertRaises(ValueError):self.load()
        self.assertEqual(len(search(self.db,'sofa','KW',now=10001)),1)
    def test_permission_and_ttl(self):
        self.write([self.row]);
        with self.assertRaises(ValueError):self.load(authorized=False)
        with self.assertRaises(ValueError):self.load(ttl_hours=49)
    def test_stale_source_rejected(self):
        self.write([self.row]);self.load()
        for timestamp in (1,10001):
            with self.assertRaises(ValueError):self.load(snapshot_at=timestamp)
        self.assertEqual(len(search(self.db,"sofa","KW",now=10001)),1)
    def test_model_and_punctuation(self):
        self.write([dict(self.row,title='Sony WH-1000XM5 headphones')]);self.load()
        self.assertEqual(len(search(self.db,'WH-1000XM5','KW',now=10001)),1)
        self.assertEqual(search(self.db,'WH-1000XM4','KW',now=10001),[])
        self.assertEqual(search(self.db,'" OR *','KW',now=10001),[])

if __name__=='__main__':unittest.main()
