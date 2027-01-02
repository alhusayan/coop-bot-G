import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
import httpx
from fastapi import FastAPI
import findzia_business as biz
import findzia_price_lab as lab

NAME='ECOVACS DEEBOT X11 OmniCyclone'
def offer(host='kuwait.microless.com',price=420.646,region='',**kw):
    return dict(url='https://'+host+'/product/x11?utm_source=private',store=host,title=NAME,
                item_kwd=price,region=region,international=bool(region),currency='AED' if region else 'KWD',**kw)

def result():
    return dict(status='ready',offers=[offer()],model='not stored user input',
                international_offers=[offer('drycleanuae.com',265.315,'ae',catalog=True)])

class Business(unittest.TestCase):
    def setUp(self):
        temp=TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path=Path(temp.name)/'business.db'
        biz.setup(self.path)

    def test_capture(self):
        for _ in range(2):
            biz.track(self.path,{},result())
        rows=biz.report(self.path)['items']
        self.assertEqual(len(rows),1)
        row=rows[0]
        self.assertEqual(row['demand'],2)
        self.assertEqual(row['offers']['ae']['fils'],265315)
        self.assertEqual(row['calc']['sell'],418646)
        self.assertNotIn('user input',str(rows))
        self.assertNotIn('private',str(rows))
        self.assertNotIn('profit',row['calc'])

    def test_ticket(self):
        options=[result(),result()]
        biz.track(self.path,{},dict(status='options',options=options))
        self.assertFalse(biz.report(self.path)['items'])
        for i in [1,1,0]:
            biz.select(self.path,{},options[i]['selection_ticket'])
        self.assertEqual(biz.report(self.path)['items'][0]['demand'],1)

    def test_private_quotes(self):
        data=result()
        biz.track(self.path,{},data)
        row=biz.report(self.path)['items'][0]
        quote=dict(id=row['id'],revision=0,supplier='test-vendor',warranty='1 yr',unit='265.315',
                   qty=10,moq=10,freight='200',fees='5',reserve='10',trusted=True,written=True,stock=True)
        biz.save(self.path,quote)
        calc=biz.report(self.path)['items'][0]['calc']
        self.assertEqual((calc['landed'],calc['cost'],calc['profit'],calc['total']),(285315,300315,118331,1183310))
        self.assertTrue(calc['viable'])
        self.assertNotIn('test-vendor',str(data))
        with self.assertRaises(biz.HTTPException):
            biz.save(self.path,quote)
        for bad in [dict(qty=0),dict(unit='-1'),dict(reserve=''),dict(fees='NaN'),dict(unit='1.1234')]:
            with self.assertRaises(ValueError):
                biz.validate(dict(quote,**bad))
        for flag in [dict(moq=11),dict(written=False),dict(stock=False),dict(trusted=False),dict(unit=500)]:
            q=biz.validate(dict(quote,**flag))
            self.assertFalse(biz.calculate(row['offers']['kw'],q,q['saved'])['viable'])
        self.assertEqual(biz.calculate({'fils':11950},None,0)['sell'],10755)
        biz.save(self.path,dict(id=row['id'],revision=1,clear=True))
        self.assertIsNone(biz.report(self.path)['items'][0]['quote'])

    def test_gulf(self):
        self.assertEqual(biz.region(dict(url='https://shop.test/p',currency='SAR')),'sa')
        self.assertTrue(lab.international(dict(url='https://shop.ae/p',country='kw',currency='KWD')))
        self.assertEqual(biz.region(dict(url='https://ae.ecovacs.com/p',currency='USD')),'ae')
        self.assertIsNone(biz.snapshot(dict(status='ready',offers=[offer(catalog=True)])))
        self.assertIsNone(biz.snapshot(dict(status='ready',offers=[offer(listing=True)])))
        self.assertIsNone(biz.snapshot(dict(status='ready',offers=[dict(offer(),title='test@example.com')])))

    def test_discovery(self):
        calls=[]
        def search(channel,args,*a,**k):
            calls.append(args['q'])
            return dict(organic=[dict(title=NAME+' wholesale',snippet='MOQ 10 units',link='https://supplier.com/p'),
                                 dict(title=NAME,snippet='SAR 3,270',link='https://store.sa/p')])
        with patch.object(biz.POOL,'submit',side_effect=lambda f,*a:f(*a)):
            for _ in range(2):
                biz.track(self.path,dict(SERPER_API_KEY=True,_serper_json=search),result())
        self.assertEqual(len(calls),2)
        row=biz.report(self.path)['items'][0]
        self.assertEqual(row['suppliers'][0]['minimum'],'10')
        self.assertEqual(row['suppliers'][1]['amount'],'SAR 3270')
        self.assertNotIn('profit',row['calc'])
        self.assertFalse(biz.advertised(dict(snippet='AED 1 monthly'),'AED'))
        self.assertFalse(biz.advertised(dict(snippet='SAR 9 SAR 1800'),'SAR'))

    def test_access(self):
        app=FastAPI()
        async def owner(req):
            return req.headers.get('authorization')=='test-owner'
        biz.install(app,self.path,{'https://findzia.com'},owner,lambda x:x)
        async def check():
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='https://api.findzia.com') as client:
                    for origin,token,status in [('https://invalid.test','test-owner',403),('https://findzia.com','visitor',403),('https://findzia.com','test-owner',200)]:
                        r=await client.post('/api/insights/business',headers={'origin':origin,'authorization':token})
                        self.assertEqual(r.status_code,status)
        asyncio.run(check())

    def test_owner_scan_and_variant_choice(self):
        from types import SimpleNamespace
        from starlette.responses import StreamingResponse
        app=FastAPI()
        async def owner(req):
            return req.headers.get('authorization')=='owner'
        biz.install(app,self.path,{'https://findzia.com'},owner,lambda x:x)
        calls=[]
        async def stream(payload):
            calls.append(payload)
            async def feed():
                yield b'{"event":"upsert","item":{"url":"a","evaluation_token":"old"}}\n'
                yield b'{"event":"done","authoritative":true,"items":[{"url":"b",'
                yield b'"evaluation_token":"new"},{"url":"c","hidden":true,"evaluation_token":"hidden"}]}\n'
            return StreamingResponse(feed())
        app.state.business_engine=SimpleNamespace(s=dict(WEB_API_ENABLED=True,
            web_api_search_stream=stream,_RefineRequest=lambda req,payload:payload))
        def phone(size):
            row=offer('mobile2000.com',445.9)
            row['title']=f'Apple iPhone 17 Pro Max {size}GB'
            return dict(status='ready',model='iPhone 17 Pro Max',storage=f'{size} GB',offers=[row])
        async def check():
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='https://api.findzia.com') as client:
                    async def send(data,token='owner'):
                        return await client.post('/api/insights/business',headers={'origin':'https://findzia.com','authorization':token},json=data)
                    data={'action':'search','query':'iPhone 17 Pro Max','offer_tokens':['injected']}
                    self.assertEqual((await send(data,'visitor')).status_code,403)
                    self.assertFalse(calls)
                    with patch.object(lab,'ranked',return_value=dict(status='options',options=[phone(256),phone(512)])) as ranked:
                        res=await send(data)
                        self.assertEqual(res.status_code,200,res.text)
                        choices=res.json()['choices']
                        self.assertEqual(calls[0],dict(query=data['query'],lang='ar',country='kw',force_specific=True))
                        self.assertEqual(ranked.call_args.args[1]['offer_tokens'],['new'])
                        self.assertEqual(len(choices),2)
                        self.assertIsNone(biz.select(self.path,{},choices[1]['ticket']))
                        self.assertFalse(biz.report(self.path)['items'])
                        pick=dict(action='choose',ticket=choices[1]['ticket'])
                        out=(await send(pick)).json()
                        row=out['items'][0]
                        self.assertEqual(row['id'],out['focus'])
                        self.assertIn('512GB',row['name'])
                        self.assertEqual(row['calc']['sell'],443900)
                        self.assertEqual(row['demand'],0)
                        self.assertEqual((await send(pick)).status_code,409)
                    with patch.object(lab,'ranked',return_value=phone(512)):
                        self.assertEqual((await send(data)).json()['focus'],out['focus'])
                    with patch.object(lab,'ranked',return_value=dict(status='no_price')):
                        self.assertEqual((await send(data)).json(),dict(choices=[]))
        asyncio.run(check())
