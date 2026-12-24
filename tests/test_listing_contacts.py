import tempfile
import unittest
import uuid
from contextlib import closing
from unittest.mock import patch

from fastapi import HTTPException
from findzia_listings import Listings, seller_contacts, service_card
from findzia_messages import history, change


class ContactTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.store = Listings(directory.name + '/test.db')
        self.store.initialize()
        verify = patch('findzia_listings.verified', return_value=True)
        verify.start()
        self.addCleanup(verify.stop)
        self.ad = dict(kind='service', country='kw', title='Test service', description='Test service listing',
                       area='Kuwait', price='', currency='', phone='+96550000000', whatsapp=0, photo=None,
                       keywords='', seller_name='', seller_email='', offer_until='', expires_at=0,
                       allow_chat=1, allow_call=0, allow_sms=0)
        self.key = self.store.submit('seller', self.ad)['id']
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE listings SET state='approved' WHERE id=?", (self.key,))

    def test_channels(self):
        self.store.initialize()
        self.assertNotIn(self.ad['phone'], str(self.store.public(self.key)))
        self.assertEqual(self.store.owned('seller', self.key, draft=True)['phone'], self.ad['phone'])
        for mask in range(1, 32):
            chat, call, sms, wa, mail = [bool(mask & 1 << bit) for bit in range(5)]
            member = dict(email='seller@example.com')
            data = dict(allow_chat=chat, allow_call=call, allow_sms=sms, whatsapp=wa,
                        seller_email=member['email'] if mail else '')
            self.store.update_contacts('seller', self.key, wa, **seller_contacts(data, member))
            public = self.store.public(self.key)
            self.assertEqual(bool(public['phone']), call and sms)
            self.assertEqual(bool(public['contact_phone']), call or wa or sms)
            self.assertEqual(bool(public['allow_chat']), chat)
            self.assertEqual(bool(public['seller_email']), mail)
            card = service_card({**public, 'phone':self.ad['phone']})
            self.assertEqual(bool(card['tel']), call)
            self.assertEqual(bool(card['phone']), call)
            self.assertEqual(bool(card['whatsapp']), wa)

    def test_validation_and_edit(self):
        for flag in [None, False, 'false', 1]:
            with self.assertRaises(HTTPException):
                seller_contacts(dict(allow_chat=flag, allow_call=False, allow_sms=False, whatsapp=False), {})
        with self.assertRaises(HTTPException):
            self.store.update_contacts('other', self.key, True, '', '')
        draft = self.store.edit_data('seller', self.key, encoded=True)
        self.store.update_contacts('seller', self.key, False, '', '', allow_call=1)
        with self.assertRaises(HTTPException):
            self.store.submit('seller', self.ad, edit_id=self.key, revision=draft['revision'])
        draft = self.store.edit_data('seller', self.key, encoded=True)
        self.store.submit('seller', self.ad, edit_id=self.key, revision=draft['revision'])
        self.assertFalse(self.store.mine('seller')[0]['allow_call'])

    def test_chat_closed(self):
        send = dict(action='send', body='hello', listing=self.key, nonce=uuid.uuid4().hex)
        thread = change(self.store.connect, 'buyer', send)['thread']
        self.store.update_contacts('seller', self.key, True, '', '', allow_chat=0)
        old = history(self.store.connect, 'buyer', thread, '', 'en', 0, 0)
        self.assertFalse(old['writable'])
        self.assertEqual(old['items'][0]['body'], 'hello')
        for buyer, key in [('buyer', thread), ('new', '')]:
            with self.assertRaises(HTTPException):
                change(self.store.connect, buyer, dict(send, thread=key, nonce=uuid.uuid4().hex))
