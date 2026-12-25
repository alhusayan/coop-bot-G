"""The guest Instagram flow uses one return to load the feed and issue a Findzia session."""
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from fastapi import FastAPI
from fastapi.testclient import TestClient
from fastapi.responses import JSONResponse
import findzia_accounts as auth
import findzia_bulk as bulk


class InstagramLogin(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        db = str(Path(tmp.name) / 'login.db')
        self.accounts = auth.Accounts(dict(FINDZIA_ACCOUNT_DB=db, FINDZIA_ACCOUNT_API_URL='https://api.findzia.com'))
        with self.accounts.connect() as conn:
            conn.execute('CREATE TABLE listing_import_usage(owner TEXT,action TEXT,created INTEGER)')
        app = FastAPI()
        app.state.findzia_accounts = self.accounts
        store = SimpleNamespace(ready=True, connect=lambda: sqlite3.connect(db))
        async def signed_in(request,mutate):
            return {'id':'signed-in-seller'}
        bulk.install(app, store, signed_in, self.accounts.body, None, JSONResponse)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        cfg = patch.dict(os.environ, FINDZIA_INSTAGRAM_APP_ID='123', FINDZIA_INSTAGRAM_APP_SECRET='fixture',
                         FINDZIA_INSTAGRAM_TEST_USERNAME='', FINDZIA_INSTAGRAM_OWNER_PHONE='+96550000001')
        cfg.start()
        self.addCleanup(cfg.stop)
        self.owner = self.accounts.login_verified_phone('+96550000001')['access_token']
        self.verifier = 'z' * 43

    def post(self, action, origin='https://findzia.com', **kw):
        kw.setdefault('preview_access',self.owner)
        return self.client.post('/api/listings/bulk/instagram-login', headers={'Origin':origin},
                                json=dict(action=action, **kw))

    def start(self):
        data = self.post('start', challenge=auth.challenge(self.verifier)).json()
        args = parse_qs(urlsplit(data['url']).query)
        self.assertEqual(args['scope'], ['instagram_business_basic'])
        self.assertEqual(args['state'], [data['state']])
        self.assertEqual(args['redirect_uri'], ['https://findzia.com/instagram/callback'])
        return dict(state=data['state'], code='one-time', verifier=self.verifier)

    @patch('findzia_bulk.ig_request')
    def test_login_and_repeat(self, mock):
        for i in range(2):
            mock.side_effect = [{'user_id':4321,'access_token':'secret-from-meta'},
                                {'username':'shop'+str(i)},
                                {'data':[dict(id='12',media_type='IMAGE',media_url='https://example.org/one.jpg')]}]
            flow = self.start()
            answer = self.post('finish', **flow)
            self.assertEqual(answer.status_code, 200)
            self.assertNotIn('secret-from-meta',answer.text)
            self.assertEqual(len(answer.json()['items']),1)
            session = answer.json()['session']
            member = self.accounts.member(session['access_token'])
            self.assertEqual(member['provider'],'instagram')
            if i:
                self.assertEqual(member['id'], previous)
            previous = member['id']
            self.assertEqual(self.post('finish', **flow).status_code,403)

    @patch('findzia_bulk.ig_request', side_effect=ValueError())
    def test_bound_return_and_failed_exchange(self, mock):
        flow=self.start()
        self.assertEqual(self.post('finish',origin='https://www.findzia.com',**flow).status_code,403)
        self.assertEqual(self.post('finish',**dict(flow,verifier='a'*43)).status_code,403)
        self.assertEqual(self.post('finish',**dict(flow,code='')).status_code,422)
        mock.assert_not_called()
        self.assertEqual(self.post('finish',**flow).status_code,502)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM fz_sessions').fetchone()[0],1)

    def test_not_configured(self):
        with patch.dict(os.environ,FINDZIA_INSTAGRAM_APP_SECRET=''):
            self.assertFalse(self.post('status').json()['available'])
            self.assertEqual(self.post('start').status_code,503)

    @patch('findzia_bulk.ig_request')
    def test_token_owner_and_pilot(self, mock):
        with patch.dict(os.environ, FINDZIA_INSTAGRAM_TEST_USERNAME='Pilot'):
            mock.side_effect=[{'user_id':1234,'access_token':'fixture-token'},
                              {'username':'other'}]
            self.assertEqual(self.post('finish',**self.start()).status_code,403)
            self.assertEqual(mock.call_count,2)
            mock.side_effect=[{'data':[{'user_id':'1234','access_token':'fixture-token'}]},
                              {'id':'789','username':'pilot'}, {'data':[]}]
            self.assertEqual(self.post('finish',**self.start()).status_code,200)
            for call, path in zip(mock.call_args_list[-2:],('/v27.0/me','/v27.0/me/media')):
                self.assertEqual(urlsplit(call.args[0]).path,path)
                self.assertEqual(call.kwargs['token'],'fixture-token')

    @patch('findzia_bulk.urllib3.PoolManager')
    def test_graph_auth_compatibility(self, pool):
        request=pool.return_value.__enter__.return_value.request
        bad=SimpleNamespace(status=400,data=b'{"error":{"code":190}}')
        ok=SimpleNamespace(status=200,data=b'{"username":"pilot"}')
        request.side_effect=[bad,ok,bad]
        url='https://graph.instagram.com/v27.0/me?fields=username'
        self.assertEqual(bulk.ig_request(url,token='fixture+token')['username'],'pilot')
        first,second=request.call_args_list
        self.assertNotIn('fixture',first.args[1])
        self.assertEqual(parse_qs(urlsplit(second.args[1]).query)['access_token'],['fixture+token'])
        self.assertNotIn('Authorization',second.kwargs['headers'])
        self.assertFalse(second.kwargs['redirect'])
        with self.assertRaises(ValueError):
            bulk.ig_request('https://example.com/me',token='fixture')
        with self.assertRaises(ValueError):
            bulk.ig_request('https://api.instagram.com/oauth/access_token',fields={'code':'fixture'})
        self.assertEqual(request.call_count,3)

    def test_private_preview(self):
        def gate(token):
            return self.client.post('/api/listings/bulk/instagram-preview',
                headers={'Origin':'https://findzia.com'},json={'preview_access':token})
        self.assertTrue(gate(self.owner).json()['allowed'])
        other=self.accounts.login_verified_phone('+96550000002')['access_token']
        fake=self.accounts.login_verified_instagram('123','567')['access_token']
        self.accounts.profile(fake,{'phone':'+96550000001'})
        for token in (None, '', other, fake):
            self.assertEqual(gate(token).status_code,403)
            for action in ('status','start','finish'):
                self.assertEqual(self.post(action,preview_access=token).status_code,403)
                self.assertEqual(self.client.post('/api/listings/bulk/instagram',
                    headers={'Origin':'https://findzia.com'},
                    json={'action':action,'preview_access':token}).status_code,403)
        with patch.dict(os.environ,FINDZIA_INSTAGRAM_OWNER_PHONE=''):
            self.assertEqual(gate(self.owner).status_code,403)
        with self.accounts.connect() as db:
            db.execute('DELETE FROM fz_sessions')
        self.assertEqual(gate(self.owner).status_code,403)

    @patch('findzia_bulk.urllib3.PoolManager')
    def test_graph_profile_and_media_owner(self, pool):
        request=pool.return_value.__enter__.return_value.request
        request.side_effect=[
            SimpleNamespace(status=200,data=b'{"data":[{"user_id":"1234","access_token":"fixture-token","permissions":"instagram_business_basic"}]}'),
            SimpleNamespace(status=400,data=b'{"error":{"code":100,"message":"Requires appsecret_proof"}}'),
            SimpleNamespace(status=200,data=b'{"data":[{"user_id":"9876","username":"pilot"}]}'),
            SimpleNamespace(status=200,data=b'{"data":[{"id":"55","media_type":"IMAGE","media_url":"https://example.org/media.jpg"}]}')]
        with patch.dict(os.environ, FINDZIA_INSTAGRAM_TEST_USERNAME='Pilot'):
            response=self.post('finish',**self.start())
        self.assertEqual(response.status_code,200)
        self.assertEqual(len(response.json()['items']),1)
        self.assertNotIn('fixture-token',response.text)
        exchange,profile,proof,media=request.call_args_list
        self.assertEqual(exchange.args[0],'POST')
        self.assertEqual(profile.args[1],'https://graph.instagram.com/v27.0/me?fields=user_id,username')
        self.assertRegex(parse_qs(urlsplit(proof.args[1]).query)['appsecret_proof'][0],r'^[a-f0-9]{64}$')
        self.assertEqual(urlsplit(media.args[1]).path,'/v27.0/9876/media')
        self.assertTrue(all(not call.kwargs['redirect'] for call in request.call_args_list))

    @patch('findzia_bulk.urllib3.PoolManager')
    def test_profile_error_no_session_no_leaks(self,pool):
        request=pool.return_value.__enter__.return_value.request
        denied=SimpleNamespace(status=400,data=b'{"error":{"code":100,"error_subcode":33,"message":"Unsupported get request: sensitive-value"}}')
        request.side_effect=[SimpleNamespace(status=200,data=b'{"user_id":"123","access_token":"private-value"}'),denied,denied]
        with patch('builtins.print') as log:
            response=self.post('finish',**self.start())
        self.assertEqual(response.status_code,502)
        self.assertEqual(response.json(),{'detail':'ig_profile'})
        self.assertIn('unsupported_get',str(log.call_args))
        self.assertNotIn('sensitive-value',str(log.call_args))
        self.assertNotIn('private-value',str(log.call_args))
        self.assertEqual(request.call_count,3)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM fz_sessions').fetchone()[0],1)

    @patch('findzia_bulk.ig_request')
    def test_permissions_and_profile_validation(self,mock):
        auth={'access_token':'fixture','user_id':123}
        for records,detail in [
            ([dict(auth,permissions=[])],'ig_permission'),
            ([auth,{'data':[]}],'ig_profile'),
            ([auth,{'username':'pilot','user_id':'../me'}],'ig_profile'),
            ([auth,{'username':'pilot'},ValueError(),ValueError()],'ig_media')]:
            mock.side_effect=records
            self.assertEqual(self.post('finish',**self.start()).json(),{'detail':detail})
