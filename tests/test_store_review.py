import asyncio
from contextlib import closing
from dataclasses import replace
from datetime import datetime, timezone, timedelta
from pathlib import Path
import sqlite3
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

import findzia_store_review as review
import findzia_discover as discover


def offer(host, price=100, scope='global', currency='KWD'):
    return dict(title='Same product model 123', price=price, scope=scope, currency=currency,
                url='https://'+host+'/products/example', merchant='Elverys', image='https://catalog.example/item')


TODAY = datetime.now(timezone.utc).date()
CHECKED = replace(review.REVIEWS['elverys.ie'], reviewed=TODAY.isoformat())
FEEDS = {'cert': (1, {'phish.example'}), 'fake': (1, {'fake.example'})}


class ReviewTest(unittest.TestCase):
    def test_domain_boundaries_and_exclusions(self):
        self.assertFalse(review.host_of('http://elverys.ie/'))
        self.assertFalse(review.host_of('https://elverys.ie@fake.example'))
        self.assertFalse(review.host_of('https://elverys.ie:8080/'))
        self.assertFalse(review.host_of('https://elverys.ie\\@different.com/'))
        self.assertEqual(review.host_of('https://BÜCHER.example/'), 'xn--bcher-kva.example')
        with patch.dict(review.REVIEWS, {'elverys.ie': CHECKED, 'fake.example': CHECKED}):
            rows = [offer(v) for v in ['WWW.ELVERYS.IE.', 'fake.example', 'www.phish.example',
                     'elverys.ie.example', 'sub.elverys.ie', 'notfake.example', 'fake.example.other.com']]
            rows.append(dict(offer('clean.example'), image='https://phish.example/f.jpg'))
            results = review.assess(rows, FEEDS)
            self.assertEqual([row['host'] for row in results],
                ['www.elverys.ie','elverys.ie.example','sub.elverys.ie','notfake.example','fake.example.other.com'])
            self.assertEqual([row['trust'] for row in results], ['reviewed']+['unknown']*4)
            self.assertNotIn('evidence', results[-1])

    def test_evidence_freshness_and_location_first(self):
        rows = [offer('ordinary.example'), offer('elverys.ie'), offer('local.example', scope='local')]
        with patch.dict(review.REVIEWS, {'elverys.ie': CHECKED}):
            out = review.assess(rows, FEEDS)
            self.assertEqual([x['host'] for x in out], ['local.example','elverys.ie','ordinary.example'])
            self.assertEqual(out[1]['evidence']['registered'], 2003)
            self.assertEqual(review.assess(out, {'cert': FEEDS['cert']})[1]['trust'], 'unknown')
            self.assertNotIn('evidence', review.assess(out, {})[1])
        stale = replace(CHECKED, reviewed=(TODAY-timedelta(days=90)).isoformat())
        with patch.dict(review.REVIEWS, {'elverys.ie': stale}):
            self.assertTrue(all(x['trust']=='unknown' for x in review.assess(rows, FEEDS)))

    def test_price_alert_never_blocks_or_mixes_currencies(self):
        rows = [offer(f'shop{i}.example', n) for i,n in enumerate([30,99,100,105])]
        mixed = rows[:3] + [dict(rows[-1], currency='USD'), offer('www.shop2.example'),
                           dict(offer('unrelated.example'), title='Different product 999')]
        self.assertFalse(any(r.get('price_check') for r in review.assess(mixed, FEEDS)))
        self.assertEqual([bool(r.get('price_check')) for r in review.assess(rows, FEEDS)],
                         [True,False,False,False])

    def test_reports_require_recent_offer_and_do_not_block(self):
        app=FastAPI()
        with tempfile.TemporaryDirectory() as folder:
            store=SimpleNamespace(path=Path(folder)/'store.db')
            discover.install(app, store, {'kw':'KWD'}, lambda x:x, None)
            url='/api/listings/discover/report'
            params={'host':'ordinary.example','reason':'payment'}
            origin={'Origin':'https://findzia.com'}
            with patch.object(review.Warnings, 'run', new=idle), patch.object(review.Warnings, 'active', return_value=FEEDS), \
                 patch.object(discover, 'offers', return_value=[offer('ordinary.example'),offer('fake.example')]), \
                 TestClient(app) as client:
                self.assertEqual(client.post(url,params=params).status_code,403)
                def report(**fields):
                    return client.post(url,params={**params,**fields},headers=origin)
                def get():
                    return client.get('/api/listings/discover?country=KW&q=product').json()['items']
                self.assertEqual(report().status_code,422)
                before=get()
                self.assertEqual([r['host'] for r in before], ['ordinary.example'])
                self.assertEqual(report(reason='bad data').status_code,422)
                self.assertEqual(report(host='fake.example').status_code,422)
                for _ in range(2):
                    self.assertTrue(report().json()['received'])
                self.assertEqual(before,get())
            with closing(sqlite3.connect(Path(folder)/'market-reports.sqlite3')) as db:
                self.assertEqual(db.execute('select host,reason,total from reports').fetchall(),
                                 [('ordinary.example','payment',1)])


async def idle(self):
    await asyncio.Event().wait()


class FeedTest(unittest.IsolatedAsyncioTestCase):
    async def test_cached_snapshot_and_failure_modes(self):
        with tempfile.TemporaryDirectory() as folder:
            warnings = review.Warnings(Path(folder))
            body = '# header\n'+'\n'.join(f'bad{i}.example' for i in range(1000))
            async def refresh(text):
                async with httpx.AsyncClient(transport=httpx.MockTransport(
                        lambda req:httpx.Response(200, text=text))) as http:
                    await warnings.update('cert', http)
            await refresh(body)
            self.assertIn('bad123.example',warnings.active()['cert'][1])
            await refresh('<html>Invalid snapshot</html>')
            self.assertIn('bad123.example',warnings.active()['cert'][1])
            snapshot=review.Warnings(Path(folder))
            snapshot.load()
            self.assertEqual(snapshot.active(),warnings.active())
            with patch.object(review.time,'time',return_value=time.time()+review.DAY+1):
                self.assertFalse(snapshot.active())
            await refresh(body.replace('bad123.', 'new123.'))
            self.assertNotIn('bad123.example',warnings.active()['cert'][1])
