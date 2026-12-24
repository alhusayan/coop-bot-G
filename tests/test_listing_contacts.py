import tempfile
import unittest
import uuid
from contextlib import closing
from unittest.mock import patch

from fastapi import HTTPException
from findzia_listings import Listings, seller_contacts, service_card
from findzia_messages import history, change, unread, inbox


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

    def test_inbox_badge_is_private_and_counts_threads(self):
        connect = self.store.connect
        def send(buyer):
            return change(connect, buyer, dict(action='send', listing=self.key, body='hello', nonce=uuid.uuid4().hex))['thread']
        first = send('buyer')
        send('buyer')
        second = send('another')
        self.assertEqual(unread(connect, 'seller'), dict(unread=True, count=2))
        self.assertEqual(unread(connect, 'buyer'), dict(unread=False, count=0))
        items = history(connect, 'seller', first, '', 'ar', 0, 0)['items']
        for item, remaining in zip(items, [2, 1]):
            change(connect, 'seller', dict(action='read', thread=first, through=item['id']))
            self.assertEqual(unread(connect, 'seller')['count'], remaining)
        self.assertEqual(unread(connect, 'seller')['count'], 1)
        self.assertEqual(len(inbox(connect, 'seller', 'ar', 0)['items']), 2)
        self.assertEqual([r['thread'] for r in inbox(connect, 'seller', 'ar', 0, True)['items']], [second])
        self.assertFalse(inbox(connect, 'another', 'en', 0, True)['items'])

    def test_message_seller_distinguishes_owners_and_scopes_enquiries(self):
        connect=self.store.connect
        self.assertNotIn('own',self.store.public(self.key))
        self.assertNotIn('owner',self.store.public(self.key,viewer='buyer'))
        self.assertTrue(self.store.public(self.key,viewer='seller')['own'])
        self.assertFalse(self.store.public(self.key,viewer='buyer')['own'])
        own=history(connect,'seller','',self.key,'ar',0,0)
        self.assertTrue(own['own'])
        self.assertEqual(own['ad']['id'],self.key)
        start=history(connect,'buyer','',self.key,'ar',0,0)
        self.assertTrue(start['writable'])
        self.assertEqual(start['items'],[])
        def send(key,member):
            return change(connect,member,dict(action='send',listing=key,body='hello',nonce=uuid.uuid4().hex))['thread']
        with self.assertRaises(HTTPException) as e:
            send(self.key,'seller')
        self.assertEqual(e.exception.status_code,403)
        other=self.store.submit('seller',dict(self.ad,title='Another service',description='Another listing'))['id']
        with closing(connect()) as db, db:
            db.execute("UPDATE listings SET state='approved' WHERE id=?", (other,))
        first=send(self.key,'buyer')
        send(other,'buyer')
        self.assertEqual(history(connect,'buyer','',self.key,'ar',0,0)['thread'],first)
        self.assertEqual(len(inbox(connect,'seller','ar',0)['items']),2)
        self.assertEqual([r['thread'] for r in inbox(connect,'seller','ar',0,True,self.key)['items']],[first])
        for user in ['buyer','unrelated']:
            self.assertEqual(inbox(connect,user,'ar',0,False,self.key)['items'],[])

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

    @patch('findzia_listings.verified',return_value=False)
    def test_inbox_only_and_lifetime(self, verify):
        from findzia_listings import prepare, DAY
        data = dict(self.ad, allow_call=False, allow_sms=False, whatsapp=False, allow_chat=True,
                    consent=True, offer_until='2099-12-31', title='Private listing')
        def make():
            return {**prepare(data, {'kw':'KWD'}, {}), **seller_contacts(data,{})}
        self.assertEqual(make()['phone'],'')
        key = self.store.submit('first', make())['id']
        self.assertNotEqual(key, self.store.submit('second', make())['id'])
        verify.assert_not_called()
        self.assertFalse(self.store.mine('first')[0]['has_phone'])
        approve=lambda row: ('approved','',[],[])
        self.store.review_one(approve)
        self.store.review_one(approve)
        ad=self.store.public(key)
        self.assertEqual(ad['expires_at']-ad['published'],30*DAY)
        self.assertEqual(ad['offer_until'],'')
        self.assertFalse(ad['contact_phone'])
        with self.assertRaises(HTTPException):
            self.store.update_contacts('first',key,True,'','')
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE listings SET published=published-86400,expires_at=expires_at-86400 WHERE id=?", (key,))
        draft=self.store.edit_data('first',key,encoded=True)
        self.store.submit('first',make(),edit_id=key,revision=draft['revision'])
        self.store.review_one(approve)
        self.assertEqual(self.store.public(key)['expires_at'],ad['expires_at']-DAY)
        for flag in ('allow_call','allow_sms','whatsapp'):
            data[flag]=True
            with self.assertRaises(HTTPException) as e:
                self.store.submit('third',make())
            self.assertEqual(e.exception.detail,'verify_phone')
            data[flag]=False
        self.store.withdraw('first',key)
        with self.assertRaises(HTTPException):
            self.store.public(key)

    def test_expired_listing_stops_contact(self):
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE listings SET expires_at=unixepoch()-1 WHERE id=?", (self.key,))
        self.assertEqual(self.store.mine('seller')[0]['state'],'expired')
        with self.assertRaises(HTTPException):
            self.store.public(self.key)
        with self.assertRaises(HTTPException):
            self.store.update_contacts('seller',self.key,True,'','')
        with self.assertRaises(HTTPException):
            change(self.store.connect,'buyer',dict(action='send',body='hello',listing=self.key,nonce=uuid.uuid4().hex))

    def send_chat(self, user, key=None, thread=None):
        return change(self.store.connect, user, dict(action='send', listing=key or self.key,
                      thread=thread, body='Hello', nonce=uuid.uuid4().hex))['thread']

    def rate(self, user, thread, speed=4, credibility=5):
        return change(self.store.connect, user, dict(action='rate', thread=thread,
                      speed=speed, credibility=credibility))['rating']

    def test_only_buyer_can_rate_after_a_recent_reply(self):
        room = self.send_chat('buyer')
        def rating(user):
            return history(self.store.connect, user, room, '', 'ar', 0, 0)['rating']
        self.assertIsNone(rating('buyer'))
        with self.assertRaises(HTTPException):
            self.rate('buyer', room)
        self.send_chat('seller', thread=room)
        self.assertEqual(rating('buyer'), {})
        for user, code in [('seller', 403), ('other', 404)]:
            with self.assertRaises(HTTPException) as err:
                self.rate(user, room)
            self.assertEqual(err.exception.status_code, code)
        for invalid in [True, None, '5', 0, 6, 2.5]:
            with self.assertRaises(HTTPException):
                self.rate('buyer', room, invalid)
        self.assertEqual(self.rate('buyer', room), dict(speed=4, credibility=5))
        self.assertEqual(rating('buyer'), dict(speed=4, credibility=5))
        self.assertIsNone(rating('seller'))
        ad = self.store.public(self.key)
        self.assertFalse({'owner', 'rating_owner'} & ad.keys())
        self.assertEqual(ad['seller_rating'], {})
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE chat_messages SET created=created-31*86400")
        self.assertIsNone(rating('buyer'))
        with self.assertRaises(HTTPException):
            self.rate('buyer', room)

    def test_reputation_across_ads_thresholds_edits_and_deletion(self):
        from findzia_messages import account_key
        key = self.store.submit('seller', dict(self.ad, title='Another service', description='Another listing'))['id']
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE listings SET state='approved' WHERE id=?", (key,))
        def summary():
            return self.store.public(key)['seller_rating']
        for i in range(5):
            buyer = 'buyer'+str(i)
            room = self.send_chat(buyer)
            self.send_chat('seller', thread=room)
            self.rate(buyer, room, 4, 1 if i<3 else 5)
            if i<2:
                self.assertEqual(summary(), {})
            elif i<4:
                self.assertFalse(summary()['caution'])
        self.assertEqual(summary(), dict(count=5, score=3.3, speed=4, credibility=2.6, caution=True))
        other = self.send_chat('buyer0', key=key)
        self.send_chat('seller', thread=other)
        self.rate('buyer0', other, 4, 5)
        with closing(self.store.connect()) as db, db:
            db.execute('DELETE FROM listings WHERE id=?', (self.key,))
        self.assertEqual(summary(), dict(count=5, score=3.7, speed=4, credibility=3.4, caution=False))
        with closing(self.store.connect()) as db, db:
            db.execute('INSERT INTO listing_erased_owners VALUES(?,unixepoch())', (account_key('buyer1'),))
        self.assertEqual(summary()['count'], 4)
        with closing(self.store.connect()) as db, db:
            db.execute('UPDATE seller_ratings SET updated=updated-366*86400')
        self.assertEqual(summary(), {})

    def test_response_rate_counts_missed_and_late_replies_once_per_buyer(self):
        for i in range(5):
            buyer = 'buyer'+str(i)
            room = self.send_chat(buyer)
            self.send_chat(buyer, thread=room)
            if i<3:
                self.send_chat('seller', thread=room)
        def summary():
            return self.store.public(self.key)['seller_rating']
        self.assertEqual(summary(), {})
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE seller_responses SET asked=asked-86402, answered=answered-86402")
            db.execute("UPDATE seller_responses SET answered=asked+86401 WHERE thread=?", (room,))
        self.assertEqual(summary(), dict(reply_percent=60, enquiries=5))
        self.send_chat('seller', thread=room)
        self.assertEqual(summary()['reply_percent'], 60)
        with closing(self.store.connect()) as db, db:
            db.execute('UPDATE seller_responses SET asked=asked-90*86400')
        self.assertEqual(summary(), {})
