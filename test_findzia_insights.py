import json, tempfile, time, unittest
from pathlib import Path
from fastapi import FastAPI
from fastapi.testclient import TestClient
from findzia_accounts import Accounts, digest
from findzia_billing import Credits
from findzia_listings import Listings
import findzia_insights as ins
from unittest.mock import patch


class OwnerReport(unittest.TestCase):
    def test_report(self):
        now=int(time.time())
        with tempfile.TemporaryDirectory() as tmp, patch.object(ins,'OWNER',digest('owner@example.org')):
            base=Path(tmp)
            accounts=Accounts(dict(FINDZIA_ACCOUNT_DB=str(base/'accounts.db'),FINDZIA_ACCOUNT_API_URL='https://api.findzia.com'))
            self.assertTrue(accounts.available)
            credits=Credits(accounts)
            self.assertTrue(credits.available)
            store=Listings(str(base/'listings.db'))
            store.initialize()
            with accounts.connect() as db:
                for uid,provider,email in [('own','google','Owner@Example.org'),('wrong','apple','owner@example.org'),('other','google','not@example.org'),('anon','guest','')]:
                    db.execute("INSERT INTO fz_members(id,provider,subject,email,name,created) VALUES(?,?,?,?,'',?)",(uid,provider,uid,email,now))
                    db.execute("INSERT INTO fz_sessions VALUES(?,?,?)",(digest(uid),uid,now+1000))
                    db.execute("INSERT INTO fz_credit_grants VALUES(?,?, 'trial','demo',3,3,?,NULL,0)",(uid,uid,now))
                for i,(uid,path,state) in enumerate([('own','/api/search','spent'),('other','/api/search/image/stream','spent'),('other','/api/search','refunded'),('other','/api/search/more','spent'),('anon','/api/services/search','spent')]):
                    db.execute("INSERT INTO fz_credit_requests VALUES(?,?,?,'text',?,?,?,?)",(uid,str(i),uid,path,state,now,now))
                for mode in ('live','sandbox'):
                    gid=digest('paddle_'+mode+':tx')
                    db.execute("INSERT INTO fz_billing_events VALUES(?,'txn:tx','ok',?)",('paddle_'+mode,now))
                    db.execute("INSERT INTO fz_credit_grants VALUES(?,'other','pack','demo',3,3,?,NULL,0)",(gid,now))
                    db.execute("INSERT INTO fz_credit_ledger(member,grant_id,delta,reason,created) VALUES('other',?,3,'verified_purchase',?)",(gid,now))
            with store.connect() as db:
                for i,(uid,state) in enumerate([('own','approved'),('other','approved'),('other','queued')]):
                    db.execute("""INSERT INTO listings(id,owner,fingerprint,kind,country,title,description,area,price,currency,phone,whatsapp,state,created,due)
                        VALUES(?,?,?,'product','kw','private','test','','2','KWD','private',0,?,?,?)""",(str(i),uid,str(i),state,now,now))
            app=FastAPI()
            ins.install_insights(app,accounts,store)
            with TestClient(app) as c:
                def post(path,token=None,**kw):
                    h={'origin':'https://findzia.com'}
                    if token:h['authorization']='Bearer '+token
                    return c.post('/api/insights/'+path,headers=h,**kw)
                self.assertEqual(post('summary').status_code,401)
                self.assertEqual(post('summary','wrong').status_code,403)
                self.assertEqual(post('summary','other').status_code,403)
                self.assertEqual(post('summary?days=90','own').status_code,400)
                self.assertFalse(post('access','other').json()['owner'])
                self.assertTrue(post('access','own').json()['owner'])
                visit=dict(day=ins.kw_day(now),visit='a'*32,visitor='b'*32,seconds=56,country='KW',searches=2)
                self.assertEqual(post('visit',json={**visit,'q':'no'}).status_code,400)
                for seconds in [56,60,56]:
                    self.assertEqual(post('visit',json={**visit,'seconds':seconds}).status_code,200)
                for uid in (None,'own',None):
                    self.assertEqual(post('visit',uid,json={**visit,'visit':'c'*32}).status_code,200)
                resp=post('summary','own')
                self.assertIn('no-store',resp.headers['cache-control'])
                data=resp.json()
                self.assertNotIn('private',resp.text)
                self.assertNotIn('@',resp.text)
                self.assertEqual((data['visitors'],data['sessions'],data['seconds'],data['market']),(1,1,60,2))
                self.assertEqual((data['ads'],data['advertisers'],data['active'],data['published']),(2,1,1,1))
                self.assertEqual((data['searches'],data['purchases'],data['buyers'],data['converted']),(2,1,1,1))
                all_data=post('summary?days=30&exclude=false','own').json()
                self.assertEqual((len(all_data['days']),all_data['sessions'],all_data['ads'],all_data['searches']),(30,2,3,3))
                with accounts.connect() as db:
                    db.execute("DELETE FROM fz_sessions WHERE member='own'")
                self.assertEqual(post('summary','own').status_code,401)

if __name__=='__main__':
    unittest.main()
