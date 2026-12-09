"""Transactional erasure, ownership preservation, and payment replay tests."""
import asyncio
import hashlib
import json
import sqlite3
import tempfile
import time
import unittest
import uuid
from pathlib import Path

from fastapi import HTTPException

from findzia_accounts import Accounts, digest
from findzia_billing import Credits
from findzia_apple import ApplePurchases
from findzia_paddle import PaddleSandbox
from findzia_myfatoorah import MyFatoorahPack
from findzia_subscription_manager import SubscriptionManager
from findzia_review_access import ReviewAccess, make_password_hash
from findzia_erasure_store import (erase_members, is_erased_member, is_erased_web_payment,
                                  web_event_is_erased)


class ErasureStoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.accounts = Accounts({'FINDZIA_ACCOUNT_DB': str(Path(self.tmp.name) / 'accounts.sqlite'),
                                  'FINDZIA_ACCOUNT_API_URL': 'https://api.findzia.com'})
        self.credits = Credits(self.accounts, {'FINDZIA_SPACES_PRICING_ENABLED': 'true'})
        self.addCleanup(lambda: asyncio.run(self.credits.runtime.close()))
        self.target, self.other = 'target-member-id', 'retained-member-id'
        self.now = int(time.time())
        with self.accounts.connect() as db:
            for member in (self.target, self.other):
                db.execute('''INSERT INTO fz_members(id,provider,subject,email,name,phone,created)
                              VALUES(?,?,?,?,?,?,?)''',
                           (member, 'google', 'subject-' + member, member + '@example.test',
                            'Profile ' + member, '+96555555555', self.now))
                db.execute('''INSERT INTO fz_credit_grants VALUES(?,?,?,?,?,?,?,?,0)''',
                           ('grant-' + member, member, 'pack', 'space_plus', 80, 80, self.now, None))
                db.execute('INSERT INTO fz_sessions VALUES(?,?,?)', (digest('session-' + member), member, self.now + 3600))
            for member in (self.target, self.other):
                db.execute('INSERT INTO fz_provider_tokens VALUES(?,?,?)', (member, 'encrypted-token-' + member, self.now))

    def erase(self, members=None, now=None):
        with self.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            return erase_members(db, members or [self.target], now or self.now)

    def test_profiles_sessions_credits_and_provider_tokens_erased_with_other_account_unchanged(self):
        request = uuid.uuid4().hex
        self.credits.reserve(self.target, request, '/api/services/search')
        self.credits.finish(self.target, request, True)
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_exchange VALUES(?,?,?,?,?,?)',
                       ('exchange-hash', self.target, 'challenge', 'flow', 'https://findzia.com', self.now + 60))
            db.execute('INSERT INTO fz_trial_claims VALUES(?,?,?)', (self.target, 'device-hash', self.now))
            db.execute('INSERT INTO fz_helper_usage VALUES(?,?,?,?)', (self.target, 1, 'guide', 1))
            db.execute('INSERT INTO fz_space_conversions VALUES(?)', ('grant-' + self.target,))
            db.execute('INSERT INTO fz_space_trial VALUES(?,?,?)', ('grant-' + self.target, 1, 2))
            db.execute('INSERT INTO fz_space_trial_overflow VALUES(?,?)', ('grant-' + self.target, 2))
            db.execute('INSERT INTO fz_erasing_members VALUES(?,?,?)', (self.target, 'operation-1', self.now))
            before = dict(db.execute('SELECT * FROM fz_members WHERE id=?', (self.other,)).fetchone())
        result = self.erase()
        self.assertEqual(result['members_removed'], 1)
        self.assertEqual(self.credits.status(self.other)['remaining'], 80)
        with self.accounts.connect() as db:
            self.assertIsNone(db.execute('SELECT 1 FROM fz_members WHERE id=?', (self.target,)).fetchone())
            self.assertEqual(dict(db.execute('SELECT * FROM fz_members WHERE id=?', (self.other,)).fetchone()), before)
            for table in ('fz_sessions', 'fz_exchange', 'fz_credit_grants', 'fz_credit_requests',
                          'fz_credit_ledger', 'fz_helper_usage', 'fz_space_allocations', 'fz_trial_claims',
                          'fz_provider_tokens', 'fz_erasing_members'):
                self.assertEqual(db.execute(f'SELECT COUNT(*) FROM {table} WHERE member=?', (self.target,)).fetchone()[0], 0, table)
            for table in ('fz_space_trial', 'fz_space_trial_overflow', 'fz_space_conversions'):
                self.assertEqual(db.execute(f'SELECT COUNT(*) FROM {table} WHERE grant_id=?', ('grant-' + self.target,)).fetchone()[0], 0)
            self.assertTrue(is_erased_member(db, self.target))
            self.assertFalse(is_erased_member(db, self.other))
            self.assertEqual(db.execute('SELECT device FROM fz_erased_trial_devices').fetchone()[0], 'device-hash')
            self.assertEqual(db.execute('SELECT hash FROM fz_erased_member_ids').fetchone()[0], hashlib.sha256(self.target.encode()).hexdigest())
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assertEqual(self.accounts.member('session-' + self.other)['id'], self.other)
        with self.assertRaises(HTTPException):
            self.accounts.member('session-' + self.target)

    def test_apple_tombstones_keep_payment_identity_without_member_or_raw_account_token(self):
        ApplePurchases(self.credits, {})
        token = str(uuid.uuid4())
        other_token = str(uuid.uuid4())
        with self.accounts.connect() as db:
            for member, value, txn in [(self.target, token, '123456'), (self.other, other_token, '654321')]:
                db.execute('INSERT INTO fz_apple_accounts VALUES(?,?)', (member, value))
                db.execute('INSERT INTO fz_apple_transactions VALUES(?,?,?,?,?,?,?)',
                           ('Sandbox', txn, member, 'com.findzia.spaces.credits80', 'grant-' + member, 0, self.now))
        self.erase()
        with self.accounts.connect() as db:
            row = dict(db.execute('SELECT * FROM fz_erased_apple_transactions').fetchone())
            self.assertEqual(set(row), {'environment', 'transaction_id', 'product', 'created'})
            self.assertEqual(row['transaction_id'], '123456')
            hashed = db.execute('SELECT hash FROM fz_erased_apple_tokens').fetchone()[0]
            self.assertEqual(hashed, hashlib.sha256(token.encode()).hexdigest())
            self.assertNotEqual(hashed, token)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_apple_accounts').fetchone()[0], 1)
            self.assertEqual(db.execute('SELECT member FROM fz_apple_transactions').fetchone()[0], self.other)

    def test_transferred_guest_trial_and_settled_usage_remain_owned_by_other_account(self):
        guest = self.credits.guest(uuid.uuid4().hex)
        token = guest['guest_token']
        member = self.credits.guest_member(token)['id']
        request = uuid.uuid4().hex
        self.credits.reserve(member, request, '/api/services/search')
        self.credits.finish(member, request, True)
        self.credits.link_guest(self.other, token)
        before = self.credits.status(self.other)
        with self.accounts.connect() as db:
            grant = dict(db.execute("SELECT * FROM fz_credit_grants WHERE member=? AND kind='trial'", (self.other,)).fetchone())
            device = db.execute('SELECT device FROM fz_guests WHERE member=?', (member,)).fetchone()[0]
            self.assertEqual(db.execute('SELECT member FROM fz_credit_requests WHERE request=?', (request,)).fetchone()[0], member)
        result = self.erase([member])
        self.assertEqual(result['transferred_requests_preserved'], 1)
        self.assertEqual(self.credits.status(self.other), before)
        with self.accounts.connect() as db:
            self.assertEqual(dict(db.execute('SELECT * FROM fz_credit_grants WHERE id=?', (grant['id'],)).fetchone()), grant)
            self.assertEqual(db.execute('SELECT member FROM fz_credit_requests WHERE request=?', (request,)).fetchone()[0], self.other)
            self.assertEqual(db.execute('SELECT member FROM fz_space_allocations WHERE request=?', (request,)).fetchone()[0], self.other)
            self.assertEqual(db.execute('SELECT member FROM fz_credit_ledger WHERE request=?', (request,)).fetchone()[0], self.other)
            self.assertIsNotNone(db.execute('SELECT 1 FROM fz_erased_trial_devices WHERE device=?', (device,)).fetchone())
            self.assertIsNone(db.execute('SELECT 1 FROM fz_guests WHERE member=?', (member,)).fetchone())
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_unrequested_guest_is_preserved_and_only_deleted_account_link_removed(self):
        guest = self.credits.guest(uuid.uuid4().hex)
        member = self.credits.guest_member(guest['guest_token'])['id']
        self.credits.link_guest(self.target, guest['guest_token'])
        self.erase()
        with self.accounts.connect() as db:
            row = db.execute('SELECT * FROM fz_guests WHERE member=?', (member,)).fetchone()
            self.assertIsNotNone(row)
            self.assertIsNone(row['linked_member'])
            self.assertIsNotNone(db.execute('SELECT 1 FROM fz_members WHERE id=?', (member,)).fetchone())
            self.assertIsNotNone(db.execute('SELECT 1 FROM fz_erased_trial_devices WHERE device=?', (row['device'],)).fetchone())

    def test_review_account_deletion_cannot_be_undone_by_environment_restart(self):
        password = 'Long-temporary-review-password-45!'
        config = {'FINDZIA_REVIEW_ACCOUNTS': json.dumps([dict(member_id='review-erasure-account',
                  username='review-erasure', password_hash=make_password_hash(password), credits=80)])}
        service = ReviewAccess(self.accounts, self.credits, config)
        response = service.sign_in({'username': 'review-erasure', 'password': password})
        self.erase(['review-erasure-account'])
        restarted = ReviewAccess(self.accounts, self.credits, config)
        with self.assertRaises(HTTPException):
            restarted.sign_in({'username': 'review-erasure', 'password': password})
        with self.assertRaises(HTTPException):
            self.accounts.member(response['access_token'])
        with self.accounts.connect() as db:
            row = db.execute('SELECT * FROM fz_review_credentials').fetchone()
            self.assertEqual(row['active'], 0)
            self.assertIsNone(row['password_hash'])
            self.assertIsNone(row['username_hash'])
            self.assertIsNone(row['member'])

    def payment_tables(self):
        for mode in ('live', 'sandbox'):
            SubscriptionManager(PaddleSandbox(self.credits, {'FINDZIA_PADDLE_ENV': mode}))
        MyFatoorahPack(self.credits, {})
        with self.accounts.connect() as db:
            db.execute('''CREATE TABLE fz_mf_apple_windows(token_hash TEXT PRIMARY KEY,intent TEXT NOT NULL,
                          member TEXT NOT NULL,email TEXT NOT NULL,expires INTEGER NOT NULL,
                          language TEXT NOT NULL,theme TEXT NOT NULL)''')

    def test_paddle_and_mf_personal_rows_erased_and_minimal_references_block_late_events(self):
        self.payment_tables()
        txn, other_txn, sub = 'txn_' + 'a' * 26, 'txn_' + 'b' * 26, 'sub_' + 'c' * 26
        intent = 'owned-paddle-intent'
        event = {'event_id': 'evt_' + 'a' * 26, 'event_type': 'transaction.completed',
                 'data': {'id': txn, 'customer': {'email': 'erased-email@example.test'},
                          'subscription_id': sub, 'custom_data': {'findzia_intent': intent}}}
        other_event = {'event_id': 'evt_' + 'b' * 26, 'event_type': 'transaction.completed',
                       'data': {'id': other_txn, 'customer': {'email': 'retained-email@example.test'}}}
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_paddle_live_checkout VALUES(?,?,?,?,?,?)', (intent, self.target, 'space_plus', txn, self.now, 'completed'))
            db.execute('INSERT INTO fz_paddle_live_checkout VALUES(?,?,?,?,?,?)', ('retained-intent', self.other, 'space_plus', other_txn, self.now, 'completed'))
            db.execute('INSERT INTO fz_paddle_live_subscription VALUES(?,?,?,?,?,?)', (sub, self.target, 'private-customer-id', 'plus', 'canceled', self.now))
            db.execute('INSERT INTO fz_paddle_live_manage_lock VALUES(?,?,?)', (sub, 'private-lock-token', self.now + 60))
            db.execute('INSERT INTO fz_paddle_live_payment_update VALUES(?,?,?,?)', ('txn_' + 'd' * 26, self.target, sub, self.now))
            for payload in (event, other_event):
                db.execute('INSERT INTO fz_paddle_live_inbox(event,payload,state) VALUES(?,?,?)',
                           (payload['event_id'], json.dumps(payload), 'done'))
            db.execute('INSERT INTO fz_billing_events VALUES(?,?,?,?)', ('paddle_live', 'txn:' + txn, 'digest-derived-from-owner', self.now))
            for mode, owner in [('live', self.target), ('sandbox', self.other)]:
                mf_intent = 'mf-intent-' + mode
                db.execute('''INSERT INTO fz_mf_orders(intent,member,mode,invoice,url,state,created,plan)
                              VALUES(?,?,?,?,?,?,?,?)''', (mf_intent, owner, mode, '10001',
                              'https://payment.example/private-invoice-link-' + mode, 'paid', self.now, 'space_plus'))
                db.execute('INSERT INTO fz_mf_sessions VALUES(?,?,?,?)', (mf_intent, 'secret-session-' + mode, self.now + 60, 'payment-' + mode))
                db.execute('INSERT INTO fz_mf_jobs(id,mode,invoice,payment) VALUES(?,?,?,?)', ('job-' + mode, mode, '10001', 'payment-' + mode))
            db.execute('INSERT INTO fz_mf_reviews(intent,requested) VALUES(?,?)', ('mf-intent-live', self.now))
            db.execute('INSERT INTO fz_mf_session_reviews VALUES(?,?)', ('mf-intent-live', 'old-intent'))
            db.execute('INSERT INTO fz_mf_apple_windows VALUES(?,?,?,?,?,?,?)', ('window-hash', 'mf-intent-live', self.target, 'window-email@example.test', self.now + 60, 'en', 'light'))
        self.erase()
        with self.accounts.connect() as db:
            self.assertTrue(web_event_is_erased(db, 'paddle_live', event))
            self.assertFalse(web_event_is_erased(db, 'paddle_sandbox', event))
            self.assertFalse(web_event_is_erased(db, 'paddle_live', other_event))
            self.assertTrue(web_event_is_erased(db, 'paddle_live', {'data': {'id': 'txn_' + 'e' * 26, 'subscription_id': sub}}))
            self.assertTrue(web_event_is_erased(db, 'paddle_live', {'data': {'custom_data': {'findzia_intent': intent}}}))
            self.assertTrue(is_erased_web_payment(db, 'paddle_live', 'intent', intent))
            self.assertTrue(web_event_is_erased(db, 'myfatoorah_live', {'Data': {'Invoice': {'Id': 10001}}}))
            self.assertFalse(web_event_is_erased(db, 'myfatoorah_sandbox', {'Data': {'Invoice': {'Id': 10001}}}))
            self.assertTrue(web_event_is_erased(db, 'myfatoorah_live', {'Data': {'ReferencedInvoice': {'Id': '10001'}}}))
            self.assertTrue(web_event_is_erased(db, 'myfatoorah_live', {'Data': {'Invoice': {'ExternalIdentifier': 'mf-intent-live'}}}))
            remaining = db.execute('SELECT payload FROM fz_paddle_live_inbox').fetchall()
            self.assertEqual([r[0] for r in remaining], [json.dumps(other_event)])
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_paddle_live_subscription').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_paddle_live_manage_lock').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_paddle_live_payment_update').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_billing_events').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT mode FROM fz_mf_orders').fetchone()[0], 'sandbox')
            self.assertEqual(db.execute('SELECT mode FROM fz_mf_jobs').fetchone()[0], 'sandbox')
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_mf_apple_windows').fetchone()[0], 0)
            serialized = json.dumps([dict(r) for r in db.execute('SELECT * FROM fz_erased_web_payments')])
            for private in (self.target, 'private-customer-id', intent, 'erased-email', 'private-invoice-link', 'secret-session'):
                self.assertNotIn(private, serialized)

    def test_renewal_grant_without_checkout_is_tombstoned_via_billing_event(self):
        txn = 'txn_' + 'r' * 26
        gid = hashlib.sha256(('paddle_live:' + txn).encode()).hexdigest()
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_credit_grants VALUES(?,?,?,?,?,?,?,?,0)', (gid, self.target, 'subscription', 'space_plus', 80, 80, self.now, self.now + 3600))
            db.execute('INSERT INTO fz_billing_events VALUES(?,?,?,?)', ('paddle_live', 'txn:' + txn, 'old-member-derived-digest', self.now))
        self.erase()
        with self.accounts.connect() as db:
            self.assertTrue(is_erased_web_payment(db, 'paddle_live', 'transaction', txn))
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_billing_events').fetchone()[0], 0)

    def test_active_requests_abort_before_erasing_or_tombstoning_identity(self):
        self.credits.reserve(self.target, uuid.uuid4().hex, '/api/services/search')
        with self.assertRaisesRegex(ValueError, 'erasure_active_credit_request'):
            self.erase()
        with self.accounts.connect() as db:
            self.assertIsNotNone(db.execute('SELECT 1 FROM fz_members WHERE id=?', (self.target,)).fetchone())
            self.assertFalse(is_erased_member(db, self.target))

    def test_requires_transaction_and_can_be_rolled_back_as_one_unit(self):
        with self.accounts.connect() as db:
            with self.assertRaisesRegex(ValueError, 'erasure_requires_transaction'):
                erase_members(db, [self.target], self.now)
        with self.assertRaisesRegex(RuntimeError, 'later-step-failed'):
            with self.accounts.connect() as db:
                db.execute('BEGIN IMMEDIATE')
                erase_members(db, [self.target], self.now)
                raise RuntimeError('later-step-failed')
        with self.accounts.connect() as db:
            self.assertIsNotNone(db.execute('SELECT 1 FROM fz_members WHERE id=?', (self.target,)).fetchone())
            self.assertFalse(is_erased_member(db, self.target))
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_credit_grants WHERE member=?', (self.target,)).fetchone()[0], 1)

    def test_unknown_future_foreign_key_blocks_full_transaction_instead_of_partial_erasure(self):
        with self.accounts.connect() as db:
            db.execute('CREATE TABLE future_private_data(member TEXT REFERENCES fz_members(id),value TEXT)')
            db.execute('INSERT INTO future_private_data VALUES(?,?)', (self.target, 'must-be-handled-explicitly'))
        with self.assertRaises(sqlite3.IntegrityError):
            self.erase()
        self.assertEqual(self.accounts.member('session-' + self.target)['id'], self.target)
        with self.accounts.connect() as db:
            self.assertFalse(is_erased_member(db, self.target))

    def test_repeating_final_erasure_is_idempotent(self):
        first = self.erase()
        second = self.erase(now=self.now + 60)
        self.assertEqual(first['members_removed'], 1)
        self.assertEqual(second['members_removed'], 0)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_erased_member_ids').fetchone()[0], 1)
            self.assertEqual(db.execute('SELECT created FROM fz_erased_member_ids').fetchone()[0], self.now)


if __name__ == '__main__':
    unittest.main()
