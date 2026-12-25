"""Guest seller login. All provider traffic is intercepted locally."""
from contextlib import closing
import os
import tempfile
import time
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from findzia_accounts import Accounts
from findzia_listings import install_listings
from test_marketplace_listings import product


class PhoneLoginTest(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        app=FastAPI()
        self.accounts=app.state.findzia_accounts=Accounts({
            'FINDZIA_ACCOUNT_DB':folder.name+'/accounts.db',
            'FINDZIA_ACCOUNT_API_URL':'https://api.findzia.com'})
        with patch.dict(os.environ,VONAGE_API_KEY='sample',VONAGE_API_SECRET='sample'):
            self.store=install_listings(app,{'kw':'KWD'},{'KWD':3},None,path=folder.name+'/ads.db')
            self.store.initialize()
        self.client=TestClient(app,headers={'origin':'https://findzia.com'})
        self.addCleanup(self.client.close)
        mock=patch('findzia_vonage_phone.requests.post')
        self.post=mock.start()
        self.addCleanup(mock.stop)
        self.phone='+96560000002'
        self.payload={'phone':'٦٠٠٠٠٠٠٢','country':'KW','sms_consent':'listing-vonage-login-v1'}
        self.path='/api/listings/phone/login/'

    def begin(self):
        self.rid=str(uuid4())
        self.post.return_value=Mock(status_code=202)
        self.post.return_value.json.return_value={'request_id':self.rid}
        result=self.client.post(self.path+'request',json=self.payload)
        self.assertEqual(result.status_code,200,result.text)
        self.assertFalse(result.json()['verified'])
        self.assertNotIn('access_token',result.json())
        self.code={**self.payload,'phone':self.phone,'challenge':result.json()['challenge'],'code':'١٢٣٤٥٦'}
        self.post.return_value=Mock(status_code=200)
        self.post.return_value.json.return_value={'request_id':self.rid,'status':'completed'}

    def confirm(self):
        return self.client.post(self.path+'confirm',json=self.code)

    def login(self):
        self.begin()
        res=self.confirm()
        self.assertEqual(res.status_code,200,res.text)
        self.assertEqual(res.headers['cache-control'],'no-store')
        self.assertTrue(res.json()['verified'])
        self.assertEqual(res.json()['member']['provider'],'phone')
        self.assertEqual(res.json()['member']['phone'],self.phone)
        return res.json()['access_token']

    def test_publish_then_new_session_recovers_own_listings(self):
        with self.accounts.connect() as db:
            db.execute("INSERT INTO fz_members(id,provider,subject,email,name,phone,created) VALUES('old','google','id','','',?,0)",(self.phone,))
        token=self.login()
        uid=self.accounts.member(token)['id']
        self.assertNotEqual(uid,'old')
        headers={'authorization':'Bearer '+token}
        result=self.client.post('/api/listings',json=product(phone=self.phone),headers=headers)
        self.assertEqual(result.status_code,202,result.text)
        self.assertEqual(self.store.mine('old'),[])
        self.assertEqual(self.confirm().status_code,422)
        self.assertEqual(self.post.call_count,2)
        self.assertEqual(self.client.post('/api/listings/phone/request',json={**self.payload,
                         'sms_consent':'listing-vonage-sms-v1'},headers=headers).json(),{'verified':True})
        with self.assertRaises(HTTPException):
            self.accounts.profile(token,{'phone':'+96560000003'})
        self.accounts.logout(token)
        self.assertEqual(self.client.get('/api/listings/mine',headers=headers).status_code,401)
        with closing(self.store.connect()) as db,db:
            db.execute('UPDATE listing_phone_checks SET created=created-61')
        next_token=self.login()
        self.assertEqual(self.post.call_count,4)
        self.assertNotEqual(next_token,token)
        self.assertEqual(self.accounts.member(next_token)['id'],uid)
        mine=self.client.get('/api/listings/mine',headers={'authorization':'Bearer '+next_token})
        self.assertEqual([a['id'] for a in mine.json()['items']],[result.json()['id']])

    def test_reject_wrong_code_wrong_number_and_expired_challenge(self):
        self.begin()
        self.assertEqual(self.client.post(self.path+'confirm',json={**self.code,'phone':'+96560000003'}).status_code,422)
        self.post.return_value.status_code=400
        self.assertEqual(self.confirm().status_code,422)
        self.post.return_value.status_code=200
        with closing(self.store.connect()) as db,db:
            db.execute('UPDATE listing_phone_checks SET created=created-301')
        self.assertEqual(self.confirm().status_code,422)
        self.assertEqual(self.post.call_count,2)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM fz_members').fetchone()[0],0)

    def test_origin_consent_and_throttle(self):
        for headers,status in [({'origin':'https://invalid.example'},403),({'authorization':'Bearer stale'},409)]:
            self.assertEqual(self.client.post(self.path+'request',json=self.payload,headers=headers).status_code,status)
        self.assertEqual(self.client.post(self.path+'request',json={**self.payload,'sms_consent':'listing-vonage-sms-v1'}).status_code,422)
        self.post.assert_not_called()
        self.begin()
        self.assertEqual(self.client.post(self.path+'request',json=self.payload).status_code,429)
        with closing(self.store.connect()) as db,db:
            peer=db.execute('SELECT login_peer FROM listing_phone_checks').fetchone()[0]
            self.assertTrue(peer)
            db.executemany("""INSERT INTO listing_phone_checks(id,owner,phone,created,digest,state,login_peer)
                VALUES(?, 'pending','',?,'','closed',?)""",[(str(uuid4()),int(time.time()),peer) for _ in range(9)])
        self.assertEqual(self.client.post(self.path+'request',json={**self.payload,'phone':'+96560000003'}).status_code,429)
        self.post.assert_called_once()

    def test_daily_limit_reports_first_open_slot_and_retries_do_not_extend_it(self):
        now = int(time.time())
        with closing(self.store.connect()) as db, db:
            db.executemany("""INSERT INTO listing_phone_checks(id,owner,phone,created,digest,state,login_peer)
                VALUES(?, 'pending',?,?,'','closed','peer')""",
                [(str(uuid4()), self.phone, now-86400+600+i*120) for i in range(8)])
        for seconds in [0, 120, 599]:
            with patch('findzia_listing_phone.time.time', return_value=now+seconds):
                result = self.client.post(self.path+'request',json=self.payload)
                self.assertEqual(result.status_code,429)
                self.assertEqual(result.json(),{'detail':'otp_limit','retry_after':600-seconds})
        self.post.assert_not_called()
        with patch('findzia_listing_phone.time.time', return_value=now+600):
            self.begin()
        self.post.assert_called_once()

    @patch.dict(os.environ, FINDZIA_INSTAGRAM_OWNER_PHONE=' +96560000002 ')
    def test_owner_login_has_30_slots_and_keeps_resend_and_verification_checks(self):
        now = int(time.time())
        # Spread requests out to stay below the independent hourly limits.
        for i in range(30):
            with patch('findzia_listing_phone.time.time', return_value=now+i*600):
                self.begin()
        with patch('findzia_listing_phone.time.time', return_value=now+18000):
            blocked = self.client.post(self.path+'request',json=self.payload)
            self.assertEqual(blocked.status_code,429)
            self.assertEqual(blocked.json(),{'detail':'otp_limit','retry_after':86400-18000})
        self.assertEqual(self.post.call_count,30)
        # Let two slots reopen so the one-minute cooldown is the binding limit.
        with patch('findzia_listing_phone.time.time', return_value=now+86400+600):
            self.begin()
            retry = self.client.post(self.path+'request',json=self.payload)
            self.assertEqual(retry.status_code,429)
            self.assertEqual(retry.json(),{'detail':'otp_wait','retry_after':60})
            self.post.return_value.status_code=400
            self.assertEqual(self.confirm().status_code,422)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM fz_sessions').fetchone()[0],0)

    @patch.dict(os.environ, FINDZIA_INSTAGRAM_OWNER_PHONE='+96560000003')
    def test_other_phone_stays_at_eight_even_with_owner_claim(self):
        now = int(time.time())
        self.payload.update({'owner':True,'preview_access':'not-a-session','daily_limit':30})
        for i in range(8):
            with patch('findzia_listing_phone.time.time',return_value=now+i*600):
                self.begin()
        with patch('findzia_listing_phone.time.time',return_value=now+4800):
            blocked=self.client.post(self.path+'request',json=self.payload)
            self.assertEqual(blocked.status_code,429)
            self.assertEqual(blocked.json(),{'detail':'otp_limit','retry_after':86400-4800})
        self.assertEqual(self.post.call_count,8)

    def test_contact_challenge_cannot_sign_in(self):
        self.begin()
        with closing(self.store.connect()) as db,db:
            db.execute("UPDATE listing_phone_checks SET login_peer=''")
        self.assertEqual(self.confirm().status_code,422)
        self.post.assert_called_once()
