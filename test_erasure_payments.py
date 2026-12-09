"""Offline payment-erasure races: temporary SQLite and mocked providers only."""
import asyncio
import base64
import copy
import hashlib
import hmac
import json
import tempfile
import time
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from fastapi import HTTPException

from findzia_accounts import Accounts
from findzia_billing import Credits
from findzia_erasure_payments import PENDING, prepare_payment_erasure
from findzia_erasure_store import erase_members, is_erased_web_payment
from findzia_myfatoorah import FIELDS, MyFatoorahPack, NoInvoiceTransactions, scalar
from findzia_paddle import PaddleSandbox
from findzia_plans import BY_ID
from findzia_subscription_manager import SubscriptionManager


class PaymentErasureTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        network = patch('requests.request', side_effect=AssertionError('No network allowed'))
        network.start()
        self.addCleanup(network.stop)
        self.accounts = Accounts({'FINDZIA_ACCOUNT_DB': str(Path(self.tmp.name) / 'db.sqlite'),
                                  'FINDZIA_ACCOUNT_API_URL': 'https://api.findzia.com'})
        self.credits = Credits(self.accounts, {'FINDZIA_PREPAID_PACKS_ENABLED': 'true',
                                               'FINDZIA_PAYMENT_PROVIDER': 'paddle'})
        self.addCleanup(lambda: asyncio.run(self.credits.runtime.close()))
        self.member = {'id': 'member-to-delete', 'email': 'review@example.test'}
        self.other = 'member-to-retain'
        self.now = int(time.time())
        with self.accounts.connect() as db:
            for mid in (self.member['id'], self.other):
                db.execute('INSERT INTO fz_members(id,provider,subject,email,name,created) VALUES(?,?,?,?,?,?)',
                           (mid, 'google', mid, self.member['email'], 'Fixture', self.now))
        self.p = PaddleSandbox(self.credits, {'FINDZIA_PADDLE_ENV': 'sandbox',
            'FINDZIA_PADDLE_API_KEY': 'pdl_sdbx_apikey_fixture',
            'FINDZIA_PADDLE_WEBHOOK_SECRET': 'fixture', 'FINDZIA_PADDLE_TEST_EMAILS': self.member['email']})
        SubscriptionManager(self.p)
        self.mf = MyFatoorahPack(self.credits, {'FINDZIA_MYFATOORAH_ENABLED': 'true',
            'FINDZIA_MYFATOORAH_ENV': 'sandbox', 'FINDZIA_MYFATOORAH_TEST_API_KEY': 'fixture',
            'FINDZIA_MYFATOORAH_WEBHOOK_SECRET': 'fixture', 'FINDZIA_MYFATOORAH_EMBEDDED_ENABLED': 'true',
            'FINDZIA_MYFATOORAH_TEST_EMAILS': self.member['email']})
        self.p.api = Mock(side_effect=AssertionError('Unexpected provider call'))
        self.mf.api = Mock(side_effect=AssertionError('Unexpected provider call'))
        self.app = SimpleNamespace(state=SimpleNamespace(findzia_credits=self.credits,
                                  findzia_paddle=self.p, findzia_myfatoorah=self.mf))

    def error(self, detail, call, code=None):
        with self.assertRaises(HTTPException) as raised:
            call()
        self.assertEqual(raised.exception.detail, detail)
        if code:
            self.assertEqual(raised.exception.status_code, code)

    def fence(self, *args):
        with self.accounts.connect() as db:
            db.execute('INSERT OR IGNORE INTO fz_erasing_members VALUES(?,?,?)',
                       (self.member['id'], 'operation', self.now))

    def prepare(self):
        return prepare_payment_erasure(self.app, [self.member['id']])

    def erase(self):
        with self.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            erase_members(db, [self.member['id']], self.now)

    def paddle_order(self, status='ready', plan='pack', local='pending', tid=None):
        tid = tid or 'txn_' + 'a' * 26
        intent = 'a' * 48
        selected = BY_ID[plan]
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_paddle_checkout VALUES(?,?,?,?,?,?)',
                       (intent, self.member['id'], plan, tid, self.now - 7200, local))
        txn = {'id': tid, 'status': status, 'origin': 'api', 'collection_mode': 'automatic',
            'currency_code': 'USD', 'custom_data': {'findzia_intent': intent}, 'payments': [],
            'items': [{'quantity': 1, 'price': {'id': self.p.prices[plan],
                'unit_price': {'amount': str(selected['amount_cents']), 'currency_code': 'USD'},
                'billing_cycle': {'interval': 'month', 'frequency': 1} if selected['interval']=='month' else None}}],
            'details': {'totals': {'grand_total': str(selected['amount_cents']), 'total': str(selected['amount_cents']),
                                   'tax': '0', 'balance': '0', 'discount': '0'}}, 'adjustments': []}
        if selected['interval'] == 'month':
            iso = lambda value: datetime.fromtimestamp(value, timezone.utc).isoformat()
            txn.update(subscription_id='sub_' + 'b' * 26, customer_id='ctm_' + 'c' * 26,
                       billing_period={'starts_at': iso(self.now), 'ends_at': iso(self.now + 86400 * 30)})
        return txn

    def mf_order(self, state='pending', invoice='101', session=False):
        intent = 'fz_fixture'
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_mf_orders(intent,member,mode,invoice,state,created,plan) VALUES(?,?,?,?,?,?,?)',
                       (intent, self.member['id'], 'sandbox', invoice, state, self.now - 7200, 'pack'))
            if session:
                db.execute('INSERT INTO fz_mf_sessions(intent,session,expires) VALUES(?,?,?)',
                           (intent, 'session_fixture', self.now + 900))
        return intent

    def assert_no_grants(self):
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_credit_grants').fetchone()[0], 0)

    def test_helper_requires_fence_and_preserves_unrelated_accounts(self):
        self.error(PENDING, self.prepare, 503)
        self.fence()
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_checkout_creation_lock VALUES(?,?,?)', (self.other, 'other-work', self.now + 60))
        self.assertEqual(self.prepare(), {'ok': True})
        self.p.api.assert_not_called()
        self.mf.api.assert_not_called()
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_members').fetchone()[0], 2)

    def test_existing_creation_and_management_locks_keep_deletion_pending(self):
        txn = self.paddle_order()
        self.fence()
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_checkout_creation_lock VALUES(?,?,?)',
                       (self.member['id'], 'running', self.now + 60))
        self.error(PENDING, self.prepare, 503)
        with self.accounts.connect() as db:
            db.execute('DELETE FROM fz_checkout_creation_lock')
            db.execute('INSERT INTO fz_paddle_manage_lock VALUES(?,?,?)', (txn['id'], 'running', self.now + 60))
        self.error(PENDING, self.prepare, 503)
        self.p.api.assert_not_called()
        with self.accounts.connect() as db:
            self.assertIsNotNone(db.execute('SELECT 1 FROM fz_paddle_checkout').fetchone())

    def test_expired_creation_lease_does_not_erase_unknown_post_outcome(self):
        self.fence()
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_paddle_checkout VALUES(?,?,?,?,?,?)',
                       ('a' * 48, self.member['id'], 'pack', None, self.now - 86400, 'uncertain'))
            db.execute('INSERT INTO fz_checkout_creation_lock VALUES(?,?,?)',
                       (self.member['id'], 'crashed', self.now - 60))
        self.error(PENDING, self.prepare, 503)
        self.p.api.assert_not_called()
        with self.accounts.connect() as db:
            self.assertFalse(is_erased_web_payment(db, self.p.provider, 'intent', 'a' * 48))
            self.assertEqual(db.execute('SELECT state FROM fz_paddle_checkout').fetchone()[0], 'uncertain')

    def test_previously_authenticated_checkout_cannot_lease_after_fence_even_legacy(self):
        self.fence()
        for prepaid in (True, False):
            self.credits.prepaid_enabled = prepaid
            self.error('account_deletion_pending', lambda: self.p.checkout(self.member, 'pack'), 409)
        self.p.api.assert_not_called()
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_checkout_creation_lock').fetchone()[0], 0)

    def test_fence_between_checkout_lease_and_payment_admission_prevents_post(self):
        with patch.object(self.p, 'recover_unmapped_checkout', side_effect=self.fence):
            self.error('account_deletion_pending', lambda: self.p.checkout(self.member, 'pack'), 409)
        self.p.api.assert_not_called()
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_paddle_checkout').fetchone()[0], 0)

    def test_paddle_ready_owned_transaction_is_canceled_before_erasure(self):
        txn = self.paddle_order()
        self.fence()
        self.p.api = Mock(side_effect=[copy.deepcopy(txn), dict(txn, status='canceled')])
        self.assertTrue(self.prepare()['ok'])
        self.assertEqual(self.p.api.call_args_list[-1].args, ('PATCH', '/transactions/' + txn['id'], {'status': 'canceled'}))
        self.assert_no_grants()
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT state FROM fz_paddle_checkout').fetchone()[0], 'canceled')

    def test_paddle_wrong_owner_active_payment_or_cancellation_timeout_never_settles(self):
        txn = self.paddle_order()
        self.fence()
        wrong = copy.deepcopy(txn)
        wrong['custom_data']['findzia_intent'] = 'another-intent'
        active = dict(txn, payments=[{'status': 'authorized'}])
        for result in (wrong, active):
            self.p.api = Mock(return_value=result)
            self.error(PENDING, self.prepare, 503)
            self.assertEqual(self.p.api.call_count, 1)
        self.p.api = Mock(side_effect=[txn, RuntimeError('timeout')])
        self.error(PENDING, self.prepare, 503)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT state FROM fz_paddle_checkout').fetchone()[0], 'pending')

    def test_completed_monthly_payment_preserves_subscription_for_cancellation_without_credits(self):
        txn = self.paddle_order('completed', 'plus')
        self.fence()
        self.p.api = Mock(return_value=txn)
        self.assertTrue(self.prepare()['ok'])
        self.assert_no_grants()
        with self.accounts.connect() as db:
            row = db.execute('SELECT * FROM fz_paddle_subscription').fetchone()
            self.assertEqual((row['id'], row['member'], row['customer']),
                             (txn['subscription_id'], self.member['id'], txn['customer_id']))
            self.assertEqual(db.execute('SELECT state FROM fz_paddle_checkout').fetchone()[0], 'completed')

    def test_mf_pending_invoice_blocks_even_failed_abandoned_or_old(self):
        self.mf_order()
        self.fence()
        self.mf.invoice_snapshot = Mock(return_value={'Invoice': {'Id': '101', 'Status': 'PENDING'},
                                                      'Transactions': [{'Status': 'FAILED'}]})
        for state in ('pending', 'failed', 'abandoned', 'canceled', 'expired'):
            with self.accounts.connect() as db:
                db.execute('UPDATE fz_mf_orders SET state=?', (state,))
            self.error(PENDING, self.prepare, 503)
        self.mf.invoice_snapshot = Mock(side_effect=NoInvoiceTransactions())
        self.error(PENDING, self.prepare, 503)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_mf_orders').fetchone()[0], 1)

    def test_mf_unknown_submitted_payment_remains_recoverable(self):
        self.mf_order('session_processing', None, True)
        self.fence()
        self.mf.api = Mock(return_value={})
        self.error(PENDING, self.prepare, 503)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT state FROM fz_mf_orders').fetchone()[0], 'session_processing')
            self.assertIsNotNone(db.execute('SELECT session FROM fz_mf_sessions').fetchone())

    def test_mf_unused_form_can_close_without_provider_configuration(self):
        self.mf_order('session_ready', None, True)
        self.fence()
        self.mf.key = ''
        self.assertTrue(self.prepare()['ok'])
        self.mf.api.assert_not_called()
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT state FROM fz_mf_orders').fetchone()[0], 'canceled')

    def test_mf_provider_terminal_status_allows_erasure_and_never_grants(self):
        self.mf_order('abandoned')
        self.fence()
        for status, attempts, expected in [('EXPIRED', [], 'expired'),
                ('CANCELED', [{'Status': 'FAILED'}], 'canceled'),
                ('PAID', [{'Status': 'SUCCESS', 'PaymentId': 'payment1'}], 'paid')]:
            self.mf.invoice_snapshot = Mock(return_value={'Invoice': {'Id': '101', 'Status': status}, 'Transactions': attempts})
            self.assertTrue(self.prepare()['ok'])
            with self.accounts.connect() as db:
                self.assertEqual(db.execute('SELECT state FROM fz_mf_orders').fetchone()[0], expected)
        self.assert_no_grants()

    def test_mf_charge_admission_racing_fence_cannot_post(self):
        intent = self.mf_order('session_ready', None, True)
        with patch.object(self.mf, 'review_unfinished', side_effect=lambda *a, **kw: self.fence()):
            self.error('account_deletion_pending', lambda: self.mf.complete_session(self.member, intent), 409)
        self.mf.api.assert_not_called()
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT state FROM fz_mf_orders').fetchone()[0], 'session_ready')

    def paddle_receive(self, event, valid=True):
        raw = json.dumps(event).encode()
        stamp = str(int(time.time()))
        sig = hmac.new(self.p.secret.encode(), stamp.encode() + b':' + raw, hashlib.sha256).hexdigest()
        return self.p.receive(raw, 'ts=' + stamp + ';h1=' + (sig if valid else 'invalid'))

    def test_signed_full_paddle_replays_cannot_restore_personal_payload_or_new_renewal(self):
        txn = self.paddle_order('completed', 'plus')
        self.p.api = Mock(return_value=txn)
        self.p.reconcile_transaction(txn['id'])
        event = {'event_id': 'evt_' + 'd' * 26, 'event_type': 'transaction.completed',
                 'data': dict(txn, customer={'email': 'personal@example.test', 'address': 'Private address'})}
        self.paddle_receive(event)
        self.erase()
        for tid in (txn['id'], 'txn_' + 'f' * 26):
            event['event_id'] = 'evt_' + 'e' * 26
            event['data']['id'] = tid
            self.paddle_receive(event)
        # A subsequent adjustment need not repeat subscription/custom data.
        # The ignored renewal must have retained its minimal transaction ID.
        adjustment = {'event_id': 'evt_' + 'g' * 26, 'event_type': 'adjustment.created',
            'data': {'id': 'adj_' + 'h' * 26, 'transaction_id': 'txn_' + 'f' * 26,
                     'customer': {'email': 'personal@example.test'}}}
        self.paddle_receive(adjustment)
        self.error('invalid_signature', lambda: self.paddle_receive(event, False), 401)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_paddle_inbox').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_paddle_subscription').fetchone()[0], 0)
        self.assert_no_grants()

    def test_paddle_deletion_during_provider_fetch_and_after_grant_cannot_reinsert_subscription(self):
        txn = self.paddle_order('completed', 'plus')
        self.p.api = Mock(side_effect=lambda *a, **kw: (self.erase(), txn)[1])
        self.assertFalse(self.p.reconcile_transaction(txn['id']))
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_paddle_subscription').fetchone()[0], 0)
        self.assert_no_grants()

    def test_paddle_deletion_between_credit_commit_and_mapping_commit(self):
        txn = self.paddle_order('completed', 'plus')
        self.p.api = Mock(return_value=txn)
        original = self.credits.apply_verified_purchase
        def grant_then_erase(**kw):
            result = original(**kw)
            self.erase()
            return result
        with patch.object(self.credits, 'apply_verified_purchase', side_effect=grant_then_erase):
            self.assertFalse(self.p.reconcile_transaction(txn['id']))
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_paddle_subscription').fetchone()[0], 0)
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assert_no_grants()

    def mf_receive(self, event, valid=True):
        signed = ','.join(k + '=' + scalar(event['Data'], k) for k in FIELDS[event['Event']['Name']])
        sig = base64.b64encode(hmac.new(self.mf.secret.encode(), signed.encode(), hashlib.sha256).digest()).decode()
        return self.mf.receive(json.dumps(event).encode(), sig if valid else 'invalid')

    def test_mf_signed_late_webhook_cannot_recreate_job_and_invalid_signature_still_fails(self):
        intent = self.mf_order()
        event = {'Event': {'Name': 'PAYMENT_STATUS_CHANGED'}, 'Data': {
            'Invoice': {'Id': '101', 'Status': 'PAID', 'ExternalIdentifier': intent},
            'Transaction': {'Status': 'SUCCESS', 'PaymentId': 'payment1'},
            'Customer': {'Email': 'personal@example.test'}}}
        self.mf_receive(event)
        self.erase()
        self.mf_receive(event)
        self.error('invalid_webhook', lambda: self.mf_receive(event, False), 400)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_mf_jobs').fetchone()[0], 0)
        self.assert_no_grants()

    def test_mf_deletion_during_provider_fetch_cannot_mint_credit(self):
        self.mf_order()
        data = {'Invoice': {'Id': '101', 'Status': 'PAID'},
                'Transaction': {'PaymentId': 'payment1', 'Status': 'SUCCESS'},
                'Amount': {'DisplayCurrency': 'USD', 'ValueInDisplayCurrency': 4.99,
                           'PayCurrency': 'USD', 'ValueInPayCurrency': 4.99}}
        self.mf.api = Mock(side_effect=lambda *a, **kw: (self.erase(), data)[1])
        self.assertFalse(self.mf.verify('payment1', '101'))
        self.assert_no_grants()


if __name__ == '__main__':
    unittest.main()
