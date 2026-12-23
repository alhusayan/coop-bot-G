import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient
from findzia_insights import install_insights, digest

public = '/api/support/tickets'
private = '/api/insights/tickets'
origin = {'Origin':'https://findzia.com'}
admin = dict(origin, Authorization='Bearer owner')
ticket = dict(request_id='c'*32, email='test+ar@example.com', topic='search', message='تجربة')


class ContactTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name)/'findzia-contact.sqlite3'
        app = FastAPI()
        email = 'owner@example.com'
        from unittest.mock import patch
        mock = patch('findzia_insights.OWNER', digest(email))
        mock.start()
        self.addCleanup(mock.stop)
        accounts = SimpleNamespace(origins={origin['Origin']},token=lambda r:r.headers['authorization'],
            member=lambda token:dict(provider='google',email=email if token=='Bearer owner' else 'user@example.com'))
        install_insights(app,accounts,SimpleNamespace(path=self.path))
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_private_and_retry(self):
        r = self.client.post(public, headers=origin,json=ticket)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(list(r.json()), ['ref'])
        ref = r.json()['ref']
        self.assertRegex(ref, '^FZ-[0-9A-F]{10}$')
        self.assertEqual(self.client.post(public,headers=origin,json=ticket).json(),r.json())
        self.assertEqual(self.client.post(public,headers=origin,json=dict(ticket, message='2')).status_code,409)
        status = private+'/'+ref+'/status?closed='
        for url in (private,status+'true'):
            for headers in (origin,dict(origin,Authorization='Bearer guest'),dict(admin,Origin='https://other.example')):
                self.assertEqual(self.client.post(url,headers=headers).status_code,403)
        self.assertEqual(self.client.post(private+'?count_only=true',headers=admin).json(), {'open':1})
        response = self.client.post(private,headers=admin)
        self.assertIn('no-store',response.headers['cache-control'])
        self.assertEqual(response.json()['items'][0]['message'],ticket['message'])
        for flag in ('true','false'):
            self.assertEqual(self.client.post(status+flag,headers=admin).status_code,200)
            self.assertEqual(self.client.post(private+'?closed='+flag,headers=admin).json()['items'][0]['ref'],ref)
        with sqlite3.connect(self.path) as db:
            db.execute('UPDATE tickets SET created=1')
        db.close()
        self.assertEqual(self.client.post(private,headers=admin).json()['items'],[])

    def test_limits(self):
        self.assertEqual(self.client.post(public,json=ticket).status_code,403)
        self.assertEqual(self.client.post(public,headers=origin,json=dict(ticket,message='a'*8300)).status_code,413)
        for field in (dict(topic='invalid'),dict(email='a@a.com?bcc=a@b.com'),dict(message=' '),
                      dict(message='a'*1201),dict(history=[]),dict(email=[])):
            self.assertEqual(self.client.post(public,headers=origin,json=dict(ticket,**field)).status_code,400)
        for i in range(7):
            result=self.client.post(public,headers=origin,json=dict(ticket,request_id=str(i)*32))
            self.assertEqual(result.status_code,200 if i<6 else 429)
