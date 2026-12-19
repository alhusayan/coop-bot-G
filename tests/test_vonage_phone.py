"""Listing verification uses fake HTTP responses only and never sends a text."""
import os
import tempfile
import time
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient

from findzia_listings import install_listings, SITE_MARKETS
import phonenumbers


class VerifyListingTest(unittest.TestCase):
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
        self.phone = '+96560000002'
        self.payload = dict(country='KW', phone=self.phone,
                            sms_consent='listing-vonage-sms-v1')
        with patch.dict(os.environ, VONAGE_API_KEY='sample', VONAGE_API_SECRET='sample'):
            store = install_listings(self.app, {k.lower():v for k,v in SITE_MARKETS.items()},
                                     {}, None, path=folder.name+'/test.db')
            store.initialize()
        self.client = TestClient(self.app, headers={'origin':'https://findzia.com'})
        self.addCleanup(self.client.close)
        mock = patch('findzia_vonage_phone.requests.post')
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
        self.assertEqual(self.call(phone='+8613123456789').status_code, 422)
        self.assertEqual(self.call(country='CN').status_code, 422)
        self.assertEqual(self.call(phone='bad').status_code, 422)
        self.assertEqual(self.client.post('/api/listings/phone/request', json=self.payload,
                         headers={'origin':'https://invalid.example'}).status_code, 403)
        self.post.assert_not_called()

    def test_all_supported_markets_and_new_accounts(self):
        channel = self.client.get('/api/listings/phone/channel').json()
        self.assertEqual(channel['provider'], 'vonage')
        self.assertTrue(channel['available'])
        self.assertNotIn('firebase', channel)
        self.assertEqual(set(channel['countries']), set(SITE_MARKETS) - {'CN'})
        for country in channel['countries']:
            with self.subTest(country=country):
                self.owner = 'member-' + country
                self.provider = 'apple' if country != 'KW' else 'google'
                self.email = ''
                number = phonenumbers.example_number_for_type(country, phonenumbers.PhoneNumberType.MOBILE)
                phone = phonenumbers.format_number(number, phonenumbers.PhoneNumberFormat.E164)
                self.rid = str(uuid4())
                self.response(202)
                start = self.call(country=country, phone=phone)
                self.assertEqual(start.status_code, 200, start.text)
                self.assertEqual(self.post.call_args.kwargs['json']['workflow'], [{'channel':'sms','to':phone[1:]}])
                self.response(200, status='completed')
                result = self.call('confirm', country=country, phone=phone,
                                   challenge=start.json()['challenge'], code='١٢٣٤٥٦')
                self.assertEqual(result.json(), {'verified':True})

    def test_failed_resend_keeps_original_challenge(self):
        challenge = self.call().json()['challenge']
        with patch('findzia_listing_phone.time.time', return_value=time.time()+65):
            self.response(409)
            self.assertEqual(self.call().status_code, 429)
            self.response(200, status='completed')
            self.assertEqual(self.call('confirm', challenge=challenge, code='123456').json(), {'verified':True})

    def test_rejection_no_retry(self):
        self.response(403)
        self.assertEqual(self.call().json()['detail'], 'otp_provider_restricted')
        self.assertEqual(self.call().status_code, 429)
        self.post.assert_called_once()

    def test_client_cannot_choose_account(self):
        start = self.call(provider='firebase', browser_delivery=True)
        self.post.assert_called_once()
        self.post.reset_mock()
        self.owner = 'other'
        self.assertEqual(self.call('confirm', owner='tester', challenge=start.json()['challenge'],
                                   code='123456').status_code, 422)
        self.post.assert_not_called()
