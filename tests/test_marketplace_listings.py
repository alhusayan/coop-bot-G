import asyncio
import base64
import io
import json
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from findzia_listing_review import draft_product, review, verdict
from findzia_listing_phone import PhoneChecks, WhatsAppCodes
from findzia_listing_search import add_results, supplement
from findzia_listings import Listings, install_listings, prepare
from findzia_services import install_services


def jpeg():
    img = Image.new('RGB', (160, 120), 'white')
    draw = ImageDraw.Draw(img)
    draw.rectangle((22, 10, 100, 75), fill='brown')
    draw.line((28, 70, 28, 105), fill='brown', width=8)
    draw.line((96, 70, 96, 105), fill='brown', width=8)
    out = io.BytesIO()
    img.save(out, format='JPEG')
    return base64.b64encode(out.getvalue()).decode()


def product(**updates):
    ad = dict(kind='product', title='Oak dining chair', description='كرسي طعام خشبي', phone='+96560000004',
              country='KW', area='Salmiya', price='١٢٫٥٠٠', consent=True, photo=jpeg())
    return {**ad, **updates}


def local(ad):
    return prepare(ad, {'kw':'KWD','us':'USD'}, {'KWD':3})


def yes(row):
    return 'approved', '', ['chair','dining','كرسي','طعام','خشبي'], ['السالمية','Salmiya']


class TestSender:
    ready = True
    def __init__(self):
        self.calls = []

    def send(self, phone, code, language):
        self.calls.append((phone, code, language))


class Accounts:
    origins = {'https://findzia.com'}
    def token(self, request):
        token = request.headers.get('authorization')
        if token not in ('Bearer owner','Bearer second'):
            raise HTTPException(401,'sign_in_required')
        return token
    def member(self, token):
        return {'id':token.split()[-1]}


class MarketplaceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Listings(str(Path(tmp.name)/'ads.db'))
        self.db.initialize()
        self.sender = TestSender()
        self.checks = PhoneChecks(self.db.connect, self.sender, b'test-only')
        self.verify('alice', '+96560000004')

    def verify(self, owner, phone):
        receipt = self.checks.request(owner, phone, 'ar')
        self.checks.confirm(owner, phone, receipt['challenge'], self.sender.calls[-1][1])

    def missing(self, key):
        for photo in (False, True):
            with self.assertRaises(HTTPException) as cm:
                self.db.public(key, photo)
            self.assertEqual(cm.exception.status_code,404)
        self.assertEqual(self.db.find('product','kw','chair'),[])

    def test_review_gate_local_search_media_and_withdrawal(self):
        ad=product()
        item=self.db.submit('alice',local(ad))
        self.assertEqual(self.db.submit('alice',local(ad))['id'], item['id'])
        self.missing(item['id'])
        self.db.review_one(yes)
        saved=self.db.public(item['id'])
        self.assertEqual((saved['price'],saved['currency']),('12.500','KWD'))
        for query in ('oak chair','كرسي طعام'):
            matches=self.db.find('product','KW',query)
            self.assertEqual([row['id'] for row in matches],[item['id']])
        self.assertFalse(self.db.find('product','US','chair'))
        self.assertFalse(self.db.find('product','kw','garden chair'))
        self.assertTrue(self.db.find('product','kw','',photo=base64.b64decode(ad['photo'])))
        with self.assertRaises(HTTPException):
            self.db.withdraw('bob',item['id'])
        self.db.withdraw('alice',item['id'])
        self.missing(item['id'])
        self.assertFalse(self.db.find('product','kw','',photo=base64.b64decode(ad['photo'])))

    def test_retry_restart_and_withdrawal_while_reviewing(self):
        key=self.db.submit('alice',local(product()))['id']
        self.db.review_one(Mock(side_effect=TimeoutError))
        self.missing(key)
        restarted=Listings(self.db.path)
        restarted.initialize()
        self.assertEqual(restarted.owned('alice',key)['state'],'queued')
        with closing(restarted.connect()) as db,db:
            db.execute('UPDATE listings SET due=0')
        def withdraw_during_review(row):
            restarted.withdraw('alice',key)
            return yes(row)
        restarted.review_one(withdraw_during_review)
        self.missing(key)

    def test_decline_is_private_and_correction_starts_new_review(self):
        key=self.db.submit('alice',local(product()))['id']
        self.db.review_one(lambda row: ('changes','photo',[],[]))
        self.assertEqual(self.db.owned('alice',key)['reason'],'photo')
        self.missing(key)
        revised=self.db.submit('alice',local(product(description='Solid oak frame')))['id']
        self.assertNotEqual(revised,key)
        self.assertEqual(self.db.owned('alice',revised)['state'],'queued')
        self.db.review_one(lambda row:('rejected','prohibited',[],[]))
        self.missing(revised)

    def test_spam_validation_and_server_owned_fields(self):
        for updates in ({'price':'-5'},{'phone':'123'},{'photo':'bad'},{'consent':False},
                        {'title':'https://invalid.test'},{'country':'??'}):
            with self.subTest(updates=updates), self.assertRaises(HTTPException):
                local(product(**updates))
        ad=local(product(state='approved',approved=True,owner='bob',currency='GBP'))
        item=self.db.submit('alice',ad)
        self.assertEqual(item['state'],'queued')
        self.assertEqual(ad['currency'],'KWD')
        with self.assertRaises(HTTPException) as duplicate:
            self.db.submit('alice',local(product(price='18',whatsapp=True)))
        self.assertEqual(duplicate.exception.status_code,409)
        for n in range(4):
            self.db.submit('alice',local(product(title='Table model '+str(n+10))))
        with self.assertRaises(HTTPException) as rate:
            self.db.submit('alice',local(product(title='Another product')))
        self.assertEqual(rate.exception.status_code,429)

    def test_stream_rest_and_single_credit_evidence(self):
        from findzia_billing import ResultEvidence
        async def source():
            for event in ({'event':'start'},{'event':'snapshot','results':[]},{'event':'done','count':0}):
                yield (json.dumps(event)+'\n').encode()
        async def go():
            evidence=ResultEvidence()
            evidence.streaming=True
            entries=[]
            async for raw in supplement(source(),self.db,'oak chair','kw','ar',''):
                evidence.consume(raw)
                entries.append(json.loads(raw))
            self.assertEqual(entries[-1]['count'],1)
            self.assertEqual(len(evidence.rows),1)
            self.assertEqual(next(e for e in entries if e['event']=='result')['item']['price_amount'],12.5)
            data=await add_results(self.db,{'results':[],'local_results':[],'local_count':0},
                                   'كرسي','kw','ar')
            self.assertEqual(data['local_count'],1)
            self.assertIn('listing?id=',data['results'][0]['url'])
        self.db.submit('alice',local(product()))
        self.db.review_one(yes)
        asyncio.run(go())

    def test_routes_require_owner_and_paid_service_search_can_use_directory(self):
        app=FastAPI()
        app.state.findzia_accounts=Accounts()
        directory=install_listings(app, {'kw':'KWD'}, {'KWD':3}, yes, self.db.path)
        directory.initialize()
        install_services(app,None,{'kw':'Kuwait'},lambda:False,directory=directory)
        client=TestClient(app)
        h={'Authorization':'Bearer owner','Origin':'https://findzia.com'}
        ad=product(kind='service',title='ورشة الريان',description='صيانة تكييف',photo='',whatsapp=True)
        self.assertEqual(client.post('/api/listings',json=ad,headers={'Origin':h['Origin']}).status_code,401)
        self.assertEqual(client.post('/api/listings',json=ad,headers={'Authorization':h['Authorization']}).status_code,403)
        self.assertEqual(client.post('/api/listings',json={**ad,'phone_verified':True},headers=h).json()['detail'],'verify_phone')
        with closing(self.db.connect()) as db,db:
            db.execute('UPDATE listing_phone_checks SET created=created-65')
        self.verify('owner', '+96560000004')
        key=client.post('/api/listings',json=ad,headers=h).json()['id']
        self.assertEqual(client.get('/api/listings/'+key).status_code,404)
        self.assertEqual(client.get('/api/listings/'+key+'/draft',headers={'Authorization':'Bearer second'}).status_code,404)
        self.assertEqual(client.get('/api/listings/'+key+'/draft',headers=h).json()['title'],ad['title'])
        directory.review_one(lambda _:('approved','',['AC','تكييف','air conditioning'],['السالمية','Salmiya']))
        for query,area in [('AC','Salmiya'),('تكييف','السالمية'),('AC','Kuwait')]:
            body={'query':query,'area':area,'country':'kw','language':'ar'}
            row=client.post('/api/services/search',json=body).json()['items'][0]
            self.assertEqual(row['source'],'findzia_listing')
            self.assertEqual(row['whatsapp'],'https://wa.me/96560000004')
        self.assertEqual(directory.find('service','kw','AC',area='الجهراء',country_name='Kuwait'),[])
        response=client.get('/api/listings/'+key)
        self.assertEqual(response.headers['Cache-Control'],'no-store')
        self.assertNotIn('owner',response.json())
        self.assertEqual(client.post('/api/listings/'+key+'/withdraw',headers=h).status_code,200)
        self.assertEqual(client.get('/api/listings/'+key).status_code,404)

    def test_phone_challenge_is_bound_limited_and_single_use(self):
        phone, owner = '+96560000005', 'bob'
        req = self.checks.request(owner, phone, 'en')
        code = self.sender.calls[-1][1]
        wrong = '000000' if code != '000000' else '111111'
        for who, number in [('alice',phone), (owner,'+96560000006')]:
            with self.assertRaises(HTTPException):self.checks.confirm(who, number, req['challenge'], code)
        with self.assertRaises(HTTPException) as rate:self.checks.request(owner, phone, 'en')
        self.assertEqual(rate.exception.status_code, 429)
        with self.assertRaises(HTTPException):self.checks.confirm(owner, phone, req['challenge'], wrong)
        with closing(self.db.connect()) as db:
            record = db.execute('SELECT digest, tries FROM listing_phone_checks WHERE id=?',(req['challenge'],)).fetchone()
        self.assertNotEqual(record['digest'],code)
        self.assertEqual(record['tries'],1)
        translated = code.translate(str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩'))
        self.assertTrue(self.checks.confirm(owner, phone, req['challenge'], translated)['verified'])
        with self.assertRaises(HTTPException):self.checks.confirm(owner, phone, req['challenge'], code)
        calls = len(self.sender.calls)
        self.assertTrue(self.checks.request(owner, phone, 'en')['verified'])
        self.assertEqual(len(self.sender.calls),calls)
        with self.assertRaises(HTTPException):self.db.submit(owner,local(product(phone='+96560000006')))
        with closing(self.db.connect()) as db,db:
            db.execute('UPDATE listing_verified_phones SET expires=0 WHERE owner=?',(owner,))
        with self.assertRaises(HTTPException):self.db.submit(owner,local(product(phone=phone)))

    def test_expiry_guess_limit_resend_and_failed_delivery(self):
        phone = '+96560000007'
        req = self.checks.request('c',phone,'ar')
        code = self.sender.calls[-1][1]
        wrong = '000001' if code != '000001' else '111111'
        for _ in range(5):
            with self.assertRaises(HTTPException):self.checks.confirm('c',phone,req['challenge'],wrong)
        with self.assertRaises(HTTPException):self.checks.confirm('c',phone,req['challenge'],code)
        with patch('findzia_listing_phone.time.time',return_value=time.time()+65):
            new = self.checks.request('c',phone,'ar')
        self.assertNotEqual(req['challenge'],new['challenge'])
        with patch('findzia_listing_phone.time.time',return_value=time.time()+400):
            with self.assertRaises(HTTPException):self.checks.confirm('c',phone,new['challenge'],self.sender.calls[-1][1])
        self.sender.send = Mock(side_effect=RuntimeError)
        with self.assertRaises(HTTPException):self.checks.request('d','+96560000008','ar')
        with closing(self.db.connect()) as db:
            self.assertEqual(db.execute("SELECT sent FROM listing_phone_checks WHERE owner='d'").fetchone()[0],0)

    def test_markets_draft_and_verification_endpoints(self):
        app=FastAPI()
        app.state.findzia_accounts=Accounts()
        photo_writer=Mock(return_value={'title':'Oak chair','description':'Brown chair with curved legs.','price':'20'})
        directory=install_listings(app,{'kw':'KWD','sa':'SAR','af':'AFN'},{'KWD':3},yes,self.db.path,
                                   sender=self.sender,otp_secret=b'test-only',writer=photo_writer)
        directory.initialize()
        c=TestClient(app)
        h={'Authorization':'Bearer owner','Origin':'https://findzia.com'}
        self.assertEqual(c.get('/api/listings/markets').json()['markets'],{'KW':'KWD','SA':'SAR'})
        item=product(country='AF',currency='USD')
        self.assertEqual(c.post('/api/listings',json=item,headers=h).json()['detail'],'market')
        data=dict(phone='٦٠٠٠٠٠٠٥',country='KW',language='ar')
        self.assertEqual(c.post('/api/listings/phone/request',json=data).status_code,403)
        received=c.post('/api/listings/phone/request',json=data,headers=h).json()
        self.assertNotIn('code',received)
        self.assertEqual(self.sender.calls[-1][0],'+96560000005')
        self.assertTrue(c.post('/api/listings/phone/confirm',headers=h,json={
            **data,'challenge':received['challenge'],'code':self.sender.calls[-1][1]}).json()['verified'])
        resp=c.post('/api/listings',headers=h,json=product(phone=data['phone'],currency='USD'))
        self.assertEqual(resp.status_code,202)
        self.assertEqual(c.post('/api/listings/product-draft',json={'photo':jpeg()},headers={'Origin':h['Origin']}).status_code,401)
        photo={'photo':jpeg(),'language':'ar','phone':'should not be shared','price':'899'}
        result=c.post('/api/listings/product-draft',json=photo,headers=h).json()['suggestion']
        self.assertEqual(result,{'title':'Oak chair','description':'Brown chair with curved legs.'})
        self.assertEqual(len(photo_writer.call_args.args),2)
        self.assertEqual(photo_writer.call_args.args[1],'ar')
        self.assertEqual(c.post('/api/listings/product-draft',json=photo,headers=h).status_code,429)
        self.assertEqual(len(directory.mine('owner')),1)

    def test_whatsapp_templates_sender_match_and_message_contract(self):
        provider=WhatsAppCodes()
        provider.sender,provider.account,provider.token='123','456','test'
        provider.api=Mock(return_value={'data':[{'id':'765'}]})
        provider.refresh()
        self.assertEqual(provider.state,'sender_mismatch')
        self.assertEqual(provider.api.call_count,1)
        provider.api.side_effect=[{'data':[{'id':'123'}]},{'data':[]},{'status':'PENDING'},{'status':'PENDING'}]
        provider.refresh()
        self.assertEqual(provider.state,'pending')
        self.assertTrue(all(c.kwargs['json']['category']=='AUTHENTICATION' for c in provider.api.call_args_list[-2:]))
        provider.api.side_effect=[{'data':[{'id':'123'}]}, {'data':[
            {'language':lang,'name':provider.name,'status':'APPROVED','category':'AUTHENTICATION'}
            for lang in ('ar','en_US')]}, {'messages':[{'id':'fixture'}]}]
        provider.refresh()
        self.assertTrue(provider.ready)
        provider.send('+96560000005','012345','ar')
        template=provider.api.call_args.kwargs['json']['template']
        self.assertEqual(template['language']['code'],'ar')
        self.assertEqual([part['parameters'][0]['text'] for part in template['components']],['012345']*2)

    def test_existing_approved_copy_template_works_when_creation_fails(self):
        p=WhatsAppCodes()
        p.sender,p.account,p.token='123','456','test'
        ready={'name':'account_code','language':'en_GB','category':'AUTHENTICATION','status':'APPROVED',
               'components':[{'type':'BUTTONS','buttons':[{'type':'URL'}]}]}
        p.api=Mock(side_effect=[{'data':[{'id':p.sender}]},{'data':[
            {**ready,'name':'invalid_promo','category':'MARKETING'},ready]},
            RuntimeError('unavailable'), RuntimeError('unavailable'),{'messages':[{'id':'fixture'}]}])
        p.refresh()
        self.assertTrue(p.ready)
        p.send('+96560000004','987654','en')
        template=p.api.call_args.kwargs['json']['template']
        self.assertEqual((template['name'],template['language']['code']),('account_code','en_GB'))

    def test_photo_writer_contract(self):
        response=Mock()
        with patch('findzia_listing_review.requests.post',return_value=response) as post:
            suggestion={'usable':True,'title':'Red chair','description':'A chair with a curved back.'}
            response.json.return_value={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(suggestion)}]}}]}
            got=draft_product(jpeg(),'en',key='fixture',model='gemini-2.5-flash')
            self.assertEqual(got['title'],'Red chair')
            data=post.call_args.kwargs['json']
            self.assertEqual(data['contents'][0]['parts'][1]['inlineData']['mimeType'],'image/jpeg')
            self.assertNotIn('price',data['generationConfig']['responseSchema']['properties'])
            response.json.return_value={'promptFeedback':{'blockReason':'SAFETY'}}
            self.assertIsNone(draft_product(jpeg(),'en',key='fixture',model='test'))

    def test_multimodal_contract_and_fail_closed_responses(self):
        good={'decision':'approve','reason':'clear','confidence':.97,'terms':['chair','كرسي'],'areas':[]}
        self.assertEqual(verdict(good)[0],'approved')
        self.assertEqual(verdict({**good,'confidence':.7})[0],'changes')
        for data in ({}, {**good,'decision':'allow'}, {**good,'reason':'fraud'}, {**good,'terms':[]}):
            with self.assertRaises(ValueError):verdict(data)
        response=Mock()
        ad=local(product())
        with patch('findzia_listing_review.requests.post',return_value=response) as post:
            response.json.return_value={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':json.dumps(good)}]}}]}
            self.assertEqual(review(ad,key='fixture',model='gemini-2.5-flash')[0],'approved')
            body=post.call_args.kwargs['json']
            self.assertEqual(body['contents'][0]['parts'][1]['inlineData']['mimeType'],'image/jpeg')
            self.assertNotIn(ad['phone'],body['contents'][0]['parts'][0]['text'])
            response.json.return_value={'promptFeedback':{'blockReason':'SAFETY'}}
            self.assertEqual(review(ad,key='fixture',model='test')[0],'rejected')
            response.json.return_value={'candidates':[{'finishReason':'MAX_TOKENS'}]}
            with self.assertRaises(ValueError):review(ad,key='fixture',model='test')
