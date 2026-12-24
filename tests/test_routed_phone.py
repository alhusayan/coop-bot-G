"""Simulated provider responses only, for the two Findzia SMS entry points."""
import os
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch, Mock
from uuid import uuid4
import phonenumbers as pn
from fastapi import FastAPI
from fastapi.testclient import TestClient

from findzia_listings import install_listings, SITE_MARKETS
from findzia_listing_phone import ROUTED_SMS, ROUTED_LOGIN


class TestRouting(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        app = FastAPI()
        async def body(request):
            return await request.json()
        self.login = Mock(return_value=dict(member=dict(id='user1')))
        app.state.findzia_accounts = SimpleNamespace(
            origins={'https://findzia.com'}, token=lambda request:'test', available=True,
            member=lambda token:dict(id='owner'), login_verified_phone=self.login,
            allow_request=lambda req:None,body=body)
        with patch.dict(os.environ,VONAGE_API_KEY='test',VONAGE_API_SECRET='test',
                        FINDZIA_FIREBASE_PROJECT_ID='findzia',FINDZIA_FIREBASE_WEB_API_KEY='test'):
            store=install_listings(app,{k.lower():v for k,v in SITE_MARKETS.items()}, {},None,path=tmp.name+'/t.db')
            store.initialize()
        self.client=TestClient(app,headers={'origin':'https://findzia.com'})
        self.addCleanup(self.client.close)
        http=patch('requests.post')
        self.post=http.start()
        self.addCleanup(http.stop)
        self.root='/api/listings/phone/'
        self.data=dict(country='KW',phone='+96560000002',sms_consent=ROUTED_LOGIN)
        self.path='login/'

    def call(self,route,**kw):
        return self.client.post(self.root+self.path+route,json={**self.data,**kw})

    def reserve(self):
        r=self.call('request')
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(r.json()['provider'],'firebase')
        return r.json()['challenge']

    def test_all_regions(self):
        cfg=self.client.get(self.root+'channel').json()
        self.assertEqual((cfg['provider'],cfg['fallback']),('firebase','vonage'))
        self.assertEqual(len(cfg['countries']),23)
        self.assertEqual(set(cfg['countries']),set(SITE_MARKETS)-{'CN'})
        for country in cfg['countries']:
            with self.subTest(country=country):
                self.path=''
                phone=pn.format_number(pn.example_number_for_type(country,pn.PhoneNumberType.MOBILE),pn.PhoneNumberFormat.E164)
                # Different owners for each authenticated seller.
                self.client.app.state.findzia_accounts.member=lambda token:dict(id='owner'+country)
                self.data=dict(country=country,phone=phone,sms_consent=ROUTED_SMS)
                key=self.reserve()
                sid=uuid4().hex
                self.assertEqual(self.call('delivery',challenge=key,verification_id=sid).json()['provider'],'firebase')
                self.post.return_value=Mock(status_code=200,json=lambda:dict(phoneNumber=phone,localId='member',idToken='mock'))
                self.assertTrue(self.call('confirm',challenge=key,code='١٢٣٤٥٦').json()['verified'])
                self.assertIn('signInWithPhoneNumber',self.post.call_args.args[0])
                self.assertEqual(self.post.call_args.kwargs['json']['sessionInfo'],sid)
        self.assertEqual(self.post.call_count,23)
        self.login.assert_not_called()

    def test_login_pin_and_single_use(self):
        key=self.reserve()
        self.assertEqual(self.call('confirm',challenge=key,code='123456',verification_id='unbound').status_code,422)
        self.assertEqual(self.call('delivery',challenge=key,verification_id='first').status_code,200)
        self.assertEqual(self.call('delivery',challenge=key,failure='sdk-unavailable').status_code,422)
        self.post.assert_not_called()
        self.post.return_value=Mock(status_code=200,json=lambda:dict(localId='x',idToken='y',phoneNumber='+96560000003'))
        self.assertEqual(self.call('confirm',challenge=key,code='123456').status_code,422)
        self.login.assert_not_called()
        self.post.return_value=Mock(status_code=200,json=lambda:dict(localId='x',idToken='y',phoneNumber=self.data['phone']))
        self.assertTrue(self.call('confirm',challenge=key,code='123456').json()['verified'])
        self.assertEqual(self.call('confirm',challenge=key,code='123456').status_code,422)
        self.login.assert_called_once_with(self.data['phone'])

    def test_one_fallback(self):
        key=self.reserve()
        rid=str(uuid4())
        self.post.return_value=Mock(status_code=202,json=lambda:dict(request_id=rid))
        def fallback(**kw):
            return self.call('delivery',challenge=key,failure='sdk-unavailable',**kw)
        self.assertEqual(fallback(phone='+96560000003').status_code,422)
        self.assertEqual(fallback().json()['provider'],'vonage')
        self.assertEqual(fallback().status_code,422)
        self.assertEqual(self.call('request').status_code,429)
        self.post.assert_called_once()
        self.post.return_value=Mock(status_code=200,json=lambda:dict(status='completed',request_id=rid))
        self.assertTrue(self.call('confirm',challenge=key,code='123456').json()['verified'])
        self.login.assert_called_once()

    def test_no_fallback(self):
        for i,reason in enumerate(['otp_captcha','otp_limit','otp_network','otp_mobile','unknown','otp_route']):
            self.data['phone']='+9656000001'+str(i)
            key=self.reserve()
            self.assertIn(self.call('delivery',challenge=key,failure=reason).status_code,(422,429))
            self.assertEqual(self.call('delivery',challenge=key,failure='sdk-unavailable').status_code,422)
        self.post.assert_not_called()
        self.login.assert_not_called()

    def test_ios_single_use(self):
        r=self.call('request',ios_delivery=True).json()
        self.assertNotIn('phone',r)
        key=r['challenge']
        def handoff(step,ticket,**kw):
            return self.client.post(self.root+'ios/'+step,json=dict(ticket=ticket,**kw))
        self.assertEqual(self.call('delivery',challenge=key,failure='sdk-unavailable').status_code,422)
        self.assertEqual(handoff('finish',r['ticket'],verification_id='test').status_code,422)
        start=handoff('start',r['ticket']).json()
        self.assertEqual(start['phone'],self.data['phone'])
        self.assertEqual(handoff('start',r['ticket']).status_code,422)
        self.assertEqual(handoff('finish',start['ticket'],verification_id='abc').json(),{'sent':True})
        self.assertEqual(handoff('finish',start['ticket'],failure='sdk-unavailable').status_code,422)
        self.post.assert_not_called()
        self.login.assert_not_called()
        self.post.return_value=Mock(status_code=200,json=lambda:dict(localId='x',idToken='y',phoneNumber=self.data['phone']))
        self.assertTrue(self.call('confirm',challenge=key,code='123456').json()['verified'])
        self.login.assert_called_once()

    def test_ios_fallback(self):
        self.path=''
        r=self.call('request',ios_delivery=True,sms_consent=ROUTED_SMS).json()
        start=self.client.post(self.root+'ios/start',json=dict(ticket=r['ticket'])).json()
        self.post.return_value=Mock(status_code=202,json=lambda:dict(request_id=str(uuid4())))
        data=dict(ticket=start['ticket'],failure='sdk-unavailable')
        self.assertEqual(self.client.post(self.root+'ios/finish',json=data).json(),{'sent':True})
        self.assertEqual(self.client.post(self.root+'ios/finish',json=data).status_code,422)
        self.post.assert_called_once()
