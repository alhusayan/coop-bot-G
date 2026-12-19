"""Pilot uses fake HTTP responses only and never sends a text."""
import os
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient

from findzia_listings import install_listings


class VerifyPilotTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.app = FastAPI()
        self.owner = 'tester'
        self.email = 'tester@example.com'
        self.provider = 'google'
        self.app.state.findzia_accounts = SimpleNamespace(
            origins={'https://findzia.com'}, token=lambda request:'test',
            member=lambda token:{'id':self.owner, 'email':self.email, 'provider':self.provider})
        self.phone = '+96500000000'
        self.payload = dict(provider='vonage', country='KW', phone=self.phone,
                            sms_consent='listing-vonage-sms-v1')
        with patch.dict(os.environ, VONAGE_API_KEY='sample', VONAGE_API_SECRET='sample',
                        FINDZIA_VONAGE_TEST_OWNER='google:Tester@example.com', FINDZIA_VONAGE_TEST_PHONE=self.phone):
            store = install_listings(self.app, {'kw':'KWD'}, {}, None, path=folder.name+'/test.db')
            store.initialize()
        self.client = TestClient(self.app, headers={'origin':'https://findzia.com'})
        self.addCleanup(self.client.close)
        for mock in (patch('findzia_listings.contact_number', side_effect=lambda value,*a,**kw:value),
                     patch('findzia_vonage_phone.requests.post')):
            self.post = mock.start()
            self.addCleanup(mock.stop)
        self.rid = str(uuid4())
        self.response(202)

    def response(self, http_status, **data):
        self.post.return_value = Mock(status_code=http_status)
        self.post.return_value.json.return_value = {'request_id':self.rid, **data}

    def call(self, endpoint='request', **data):
        return self.client.post('/api/listings/phone/'+endpoint, json={**self.payload, **data})

    def test_approval_and_replay(self):
        start = self.call()
        self.assertEqual(start.status_code, 200, start.text)
        challenge = start.json()['challenge']
        body = self.post.call_args.kwargs['json']
        self.assertEqual(body['code_length'], 6)
        self.assertEqual(body['workflow'], [{'channel':'sms','to':self.phone[1:]}])
        self.assertEqual(self.call().status_code, 429)
        self.assertEqual(self.post.call_count, 1)
        def check():
            return self.call('confirm', code='123456', challenge=challenge)
        self.response(400)
        self.assertEqual(check().status_code, 422)
        self.response(200, status='completed', request_id=str(uuid4()))
        self.assertEqual(check().status_code, 422)
        self.response(200, status='completed')
        self.assertEqual(check().json(), {'verified':True})
        self.assertEqual(check().status_code, 422)
        self.assertEqual(self.call().json(), {'verified':True})
        self.assertEqual(self.post.call_count, 4)

    def test_restrictions(self):
        self.assertEqual(self.call(sms_consent='listing-firebase-sms-v1').status_code, 422)
        self.assertEqual(self.call(phone='+96500000001').status_code, 403)
        self.owner = 'other'
        self.email = 'other@example.com'
        self.assertEqual(self.call().status_code, 403)
        self.post.assert_not_called()
        self.assertEqual(self.client.get('/api/listings/phone/channel').json()['provider'], 'firebase')

    def test_rejection_no_retry(self):
        self.response(403)
        self.assertEqual(self.call().json()['detail'], 'otp_provider_restricted')
        self.assertEqual(self.call().status_code, 429)
        self.post.assert_called_once()

    def test_client_cannot_choose_account(self):
        self.provider = 'apple'
        self.assertEqual(self.call().status_code, 403)
        self.provider = 'google'
        self.email = ''
        self.assertEqual(self.call(email='tester@example.com').status_code, 403)
        self.post.assert_not_called()
