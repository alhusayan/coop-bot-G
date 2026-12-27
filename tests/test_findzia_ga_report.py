import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import findzia_insights as ins


def data():
    return dict(days=[dict(date='2026-12-26')],started=1,
                visitors=4,sessions=5,seconds=120,market=3,searches=6,
                search=dict(text=2,image=3,services=1),ads=4,advertisers=3,
                publishers=2,published=3,active=8,status=dict(queued=1,approved=3),
                buyers=1,converted=1,searchers=4,purchases=2,paid=dict(apple=1,mf=1),
                countries={'KW':4,'SA':1},markets={'KW':4},private='secret')


class Export(unittest.TestCase):
    def test_totals(self):
        events=list(ins.ga_reports(data(),1))
        usage,ads,paid,kw,sa=[e['params'] for e in events]
        self.assertEqual((usage['fz_all_searches'],usage['fz_sec_visit'],usage['fz_sec_visitor']),(9,24,30))
        self.assertEqual((ads['fz_publish_pct'],ads['fz_active_ads']),(75,8))
        self.assertEqual((paid['fz_conversion_pct'],paid['fz_orders']),(25,2))
        self.assertEqual((kw['fz_country_visits'],sa['fz_country_ads']),(4,0))
        self.assertNotIn('secret',json.dumps(events))
        self.assertTrue(all(len(e['params'])<=25 for e in events))
        self.assertEqual(len(list(ins.ga_reports(data(),7))),3)

    def test_zero_denominators(self):
        d=data()
        d.update(visitors=0,sessions=0,ads=0,searchers=0)
        d['markets']['private-phone']=1
        result=json.dumps(list(ins.ga_reports(d,1)))
        for field in ('fz_sec_visit','fz_publish_pct','fz_conversion_pct','private-phone'):
            self.assertNotIn(field,result)

    def test_batches_and_restarts(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ins,'summary') as summary, patch.object(ins,'ga_post') as post:
            d=data()
            d['markets']={'A'+chr(65+i):2 for i in range(25)}
            summary.return_value=d
            path=Path(tmp)/'stats.sqlite'
            def run(offset=301,key='test'):
                ins.export_day(None,SimpleNamespace(ready=True),path,20000*86400-10800+offset,key)
            run(0)
            run(key='')
            post.assert_not_called()
            run()
            run()
            self.assertEqual(post.call_count,2)
            self.assertEqual([c.args[3] for c in summary.call_args_list],[1,7,30])
            self.assertTrue(all(c.args[4] for c in summary.call_args_list))
            for c in post.call_args_list:
                self.assertLessEqual(len(c.args[1]['events']),25)
                self.assertNotIn('secret',json.dumps(c.args[1]))
            post.return_value=False
            with self.assertRaises(RuntimeError):
                run(87000)
            run(87000)
            self.assertEqual(post.call_count,3)
            with closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute('select state from ga_delivery order by day').fetchall(),[('sent',),('check',)])
