"""Review-account security and billing tests use only temporary databases."""
import asyncio
import json
import tempfile
import threading
import time
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from findzia_accounts import Accounts, digest
from findzia_billing import Credits
from findzia_review_access import (ReviewAccess, install_review_access, make_password_hash,
                                  verify_password, HASH_ITERATIONS)


class ReviewAccessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.password = 'Only-a-temporary-test-password-27!'
        cls.password_hash = make_password_hash(cls.password)

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.accounts = Accounts({'FINDZIA_ACCOUNT_DB': str(Path(self.tmp.name) / 'account.sqlite'),
                                  'FINDZIA_ACCOUNT_API_URL': 'https://api.findzia.com'})
        self.credits = self.new_credits()
        self.rows = [dict(member_id='review-primary-member', username='findzia-review',
                          password_hash=self.password_hash, name='Review account', credits=80),
                     dict(member_id='review-deletion-member', username='findzia-delete',
                          password_hash=self.password_hash, name='Deletion test', credits=80)]
        self.config = {'FINDZIA_REVIEW_ACCOUNTS': json.dumps(self.rows)}
        self.service = ReviewAccess(self.accounts, self.credits, self.config)
        self.assertTrue(self.service.available)

    def new_credits(self):
        credits = Credits(self.accounts, {'FINDZIA_SPACES_PRICING_ENABLED': 'true'})
        self.addCleanup(lambda: asyncio.run(credits.runtime.close()))
        return credits

    def login(self, username='findzia-review', password=None, service=None):
        return (service or self.service).sign_in(
            {'username': username, 'password': self.password if password is None else password}, 'test-peer')

    def assert_problem(self, code, call, detail=None):
        with self.assertRaises(HTTPException) as raised:
            call()
        self.assertEqual(raised.exception.status_code, code)
        if detail is not None:
            self.assertEqual(raised.exception.detail, detail)

    def delete_demo(self, member):
        with self.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            self.assertEqual(ReviewAccess.disable_for_member(db, member), 1)
            for table in ('fz_credit_ledger', 'fz_credit_requests', 'fz_space_allocations'):
                db.execute(f'DELETE FROM {table} WHERE member=?', (member,))
            db.execute('DELETE FROM fz_credit_grants WHERE member=?', (member,))
            db.execute('DELETE FROM fz_members WHERE id=?', (member,))

    def test_hash_is_salted_strong_and_bounded(self):
        other = make_password_hash(self.password)
        self.assertNotEqual(self.password_hash, other)
        self.assertTrue(verify_password(self.password, other))
        self.assertFalse(verify_password('wrong-password', other))
        self.assertNotIn(self.password, other)
        for wrong in [other.replace(str(HASH_ITERATIONS), '1'), other + 'padding', 'sha256$anything']:
            with self.assertRaises(ValueError):
                verify_password(self.password, wrong)
        for wrong in ['', 'short', 'x' * 257]:
            with self.assertRaises(ValueError):
                make_password_hash(wrong)

    def test_login_uses_ordinary_isolated_member_session(self):
        response = self.login(' Findzia-Review ')
        self.assertEqual(set(response), {'ok', 'access_token', 'expires_at', 'member'})
        self.assertTrue(response['ok'])
        self.assertEqual(response['member']['id'], self.rows[0]['member_id'])
        self.assertEqual(response['member']['provider'], 'demo')
        self.assertEqual(response['member']['email'], '')
        self.assertAlmostEqual(response['expires_at'] - time.time(), 43_200, delta=3)
        self.assertEqual(self.accounts.member(response['access_token']), response['member'])
        other = self.login('findzia-delete')
        self.assertNotEqual(response['member']['id'], other['member']['id'])
        self.assertNotEqual(response['access_token'], other['access_token'])
        with self.accounts.connect() as db:
            stored = db.execute('SELECT hash FROM fz_sessions WHERE member=?', (response['member']['id'],)).fetchone()[0]
        self.assertEqual(stored, digest(response['access_token']))
        self.accounts.logout(response['access_token'])
        self.assert_problem(401, lambda: self.accounts.member(response['access_token']))
        self.assertEqual(self.accounts.member(other['access_token'])['id'], self.rows[1]['member_id'])

    def test_unknown_and_wrong_credentials_do_same_slow_work_and_fail_generically(self):
        with patch('findzia_review_access.hashlib.pbkdf2_hmac', wraps=__import__('hashlib').pbkdf2_hmac) as kdf:
            self.assert_problem(401, lambda: self.login(password='wrong'), 'invalid_demo_credentials')
            self.assert_problem(401, lambda: self.login(username='unknown-account'), 'invalid_demo_credentials')
            self.assertEqual(kdf.call_count, 2)
            self.assertEqual([c.args[3] for c in kdf.call_args_list], [HASH_ITERATIONS, HASH_ITERATIONS])
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_sessions').fetchone()[0], 0)

    def test_initial_credit_is_finite_spendable_and_never_refilled_or_converted_twice(self):
        member = self.rows[0]['member_id']
        self.assertEqual(self.credits.status(member)['remaining'], 80)
        for path, cost in [('/internal/spaces/design', 1), ('/api/services/search', 2)]:
            request = uuid.uuid4().hex
            self.credits.reserve(member, request, path)
            self.credits.finish(member, request, True)
        self.assertEqual(self.credits.status(member)['remaining'], 77)
        changed = [dict(r, credits=500) for r in self.rows]
        restarted = self.new_credits()
        again = ReviewAccess(self.accounts, restarted, {'FINDZIA_REVIEW_ACCOUNTS': json.dumps(changed)})
        self.assertTrue(again.available)
        self.assertEqual(restarted.status(member)['remaining'], 77)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM fz_credit_ledger WHERE member=? AND reason='app_review_allocation'", (member,)).fetchone()[0], 1)
            self.assertEqual(db.execute('SELECT quantity,plan FROM fz_credit_grants WHERE member=?', (member,)).fetchone()[:], (80, 'space_app_review'))

    def test_deletion_erases_credentials_sessions_and_prevents_restart_recreation(self):
        response = self.login()
        member = response['member']['id']
        self.delete_demo(member)
        self.assert_problem(401, lambda: self.accounts.member(response['access_token']))
        self.assert_problem(401, lambda: self.login(), 'invalid_demo_credentials')
        restarted = ReviewAccess(self.accounts, self.new_credits(), self.config)
        self.assert_problem(401, lambda: self.login(service=restarted), 'invalid_demo_credentials')
        self.assertEqual(self.login('findzia-delete', service=restarted)['member']['id'], self.rows[1]['member_id'])
        with self.accounts.connect() as db:
            self.assertIsNone(db.execute('SELECT id FROM fz_members WHERE id=?', (member,)).fetchone())
            row = db.execute('SELECT * FROM fz_review_credentials WHERE active=0').fetchone()
            self.assertIsNotNone(row)
            for field in ('username_hash', 'password_hash', 'member'):
                self.assertIsNone(row[field])
            self.assertEqual(len(row['slot']), 64)
            self.assertNotIn(member, row['slot'])
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_credit_grants WHERE member=?', (member,)).fetchone()[0], 0)

    def test_missing_member_cannot_be_recreated_even_without_explicit_hook(self):
        member = self.rows[0]['member_id']
        with self.accounts.connect() as db:
            db.execute('DELETE FROM fz_credit_grants WHERE member=?', (member,))
            db.execute('DELETE FROM fz_members WHERE id=?', (member,))
        restarted = ReviewAccess(self.accounts, self.credits, self.config)
        self.assert_problem(401, lambda: self.login(service=restarted))
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_members WHERE id=?', (member,)).fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_review_credentials WHERE active=0 AND password_hash IS NULL').fetchone()[0], 1)

    def test_deletion_racing_password_verification_cannot_issue_session(self):
        member = self.rows[0]['member_id']
        def delete_during_verification(password, encoded):
            matched = verify_password(password, encoded)
            self.delete_demo(member)
            return matched
        with patch('findzia_review_access.verify_password', side_effect=delete_during_verification):
            self.assert_problem(401, lambda: self.login())
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_sessions WHERE member=?', (member,)).fetchone()[0], 0)

    def test_pending_erasure_cannot_create_a_new_session(self):
        member = self.rows[0]['member_id']
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_erasing_members VALUES(?,?,?)',
                       (member, 'pending-erasure-operation', int(time.time())))
        self.assert_problem(401, lambda: self.login(), 'invalid_demo_credentials')
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_sessions WHERE member=?', (member,)).fetchone()[0], 0)

    def test_existing_customer_identity_is_never_claimed(self):
        customer = 'existing-google-member'
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_members(id,provider,subject,email,name,created) VALUES(?,?,?,?,?,?)',
                       (customer, 'google', 'google-subject', 'customer@example.com', 'Customer', int(time.time())))
        collision = dict(self.rows[0], member_id=customer, username='new-review-name')
        service = ReviewAccess(self.accounts, self.credits, {'FINDZIA_REVIEW_ACCOUNTS': json.dumps([collision])})
        self.assertFalse(service.available)
        self.assertEqual(service.configuration_error, 'review_provisioning_failed')
        with self.accounts.connect() as db:
            row = db.execute('SELECT provider,email FROM fz_members WHERE id=?', (customer,)).fetchone()
            self.assertEqual(tuple(row), ('google', 'customer@example.com'))
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_credit_grants WHERE member=?', (customer,)).fetchone()[0], 0)

    def test_invalid_configuration_never_provisions_partial_accounts(self):
        for rows in [[self.rows[0], self.rows[0]], [dict(self.rows[0], credits=501)],
                     [dict(self.rows[0], password_hash='weak')], [dict(self.rows[0], credits=True)]]:
            service = ReviewAccess(self.accounts, self.credits, {'FINDZIA_REVIEW_ACCOUNTS': json.dumps(rows)})
            self.assertFalse(service.available)
            self.assertEqual(service.configuration_error, 'invalid_review_configuration')
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_members').fetchone()[0], 2)

    def test_removing_configuration_disables_persisted_credentials(self):
        disabled = ReviewAccess(self.accounts, self.credits, {})
        self.assert_problem(503, lambda: self.login(service=disabled))
        one = ReviewAccess(self.accounts, self.credits, {'FINDZIA_REVIEW_ACCOUNTS': json.dumps([self.rows[1]])})
        self.assert_problem(401, lambda: self.login(service=one))
        self.assertEqual(self.login('findzia-delete', service=one)['member']['id'], self.rows[1]['member_id'])

    def test_rotating_password_revokes_old_sessions_without_refilling_balance(self):
        old = self.login()
        replacement = 'Another-long-random-test-password-93!'
        rows = [dict(self.rows[0], password_hash=make_password_hash(replacement)), self.rows[1]]
        service = ReviewAccess(self.accounts, self.credits, {'FINDZIA_REVIEW_ACCOUNTS': json.dumps(rows)})
        self.assert_problem(401, lambda: self.accounts.member(old['access_token']))
        self.assert_problem(401, lambda: self.login(service=service))
        self.assertEqual(self.login(password=replacement, service=service)['member']['id'], self.rows[0]['member_id'])
        self.assertEqual(self.credits.status(self.rows[0]['member_id'])['remaining'], 80)

    def test_dedicated_username_and_peer_throttles_expire(self):
        now = [0.0]
        self.service._clock = lambda: now[0]
        with patch('findzia_review_access.verify_password', return_value=False):
            for _ in range(6):
                self.assert_problem(401, lambda: self.login(password='wrong'))
            self.assert_problem(429, lambda: self.login())
            now[0] = 301.0
            self.assert_problem(401, lambda: self.login(password='wrong'))
            for i in range(19):
                self.assert_problem(401, lambda i=i: self.login(username=f'unknown-{i}'))
            self.assert_problem(429, lambda: self.login(username='fresh-username'))

    def test_hash_verification_concurrency_is_bounded(self):
        entered = threading.Barrier(3)
        release = threading.Event()
        def wait_then_fail(password, encoded):
            entered.wait(timeout=5)
            release.wait(timeout=5)
            return False
        with ThreadPoolExecutor(max_workers=2) as pool, patch('findzia_review_access.verify_password', side_effect=wait_then_fail):
            futures = [pool.submit(self.assert_problem, 401, lambda i=i: self.login(username=f'waiting-{i}')) for i in range(2)]
            try:
                entered.wait(timeout=5)
                self.assert_problem(429, lambda: self.login())
            finally:
                release.set()
            for future in futures:
                future.result(timeout=5)

    def test_endpoint_checks_origin_body_size_and_never_caches_tokens(self):
        app = FastAPI()
        install_review_access(app, self.accounts, self.credits, self.config)
        with TestClient(app) as client:
            path = '/api/account/auth/demo'
            body = {'username': 'findzia-review', 'password': self.password}
            self.assertEqual(client.post(path, json=body).status_code, 403)
            self.assertEqual(client.post(path, json=body, headers={'Origin': 'https://evil.example'}).status_code, 403)
            headers = {'Origin': 'https://findzia.com'}
            self.assertEqual(client.post(path, content='x' * 9000, headers=headers).status_code, 413)
            response = client.post(path, json=body, headers=headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers['Cache-Control'], 'no-store')
            self.assertEqual(self.accounts.member(response.json()['access_token'])['id'], self.rows[0]['member_id'])
            self.assertNotIn('password', response.text)
            bad = client.post(path, json=dict(body, password='wrong'), headers=headers)
            self.assertEqual(bad.status_code, 401)
            self.assertEqual(bad.json(), {'detail': 'invalid_demo_credentials'})


if __name__ == '__main__':
    unittest.main()
