"""Erasure boundary tests: isolated databases, mocked provider/Spaces calls only."""
import asyncio
import hashlib
import hmac
import json
from pathlib import Path
import secrets
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from cryptography.fernet import Fernet
from fastapi import FastAPI, HTTPException

from findzia_accounts import Accounts, digest
from findzia_billing import Credits
from findzia_account_tokens import remember_apple_token
from findzia_account_deletion import AccountDeletion, SPACES_URL
from findzia_listings import Listings


class Response:
    def __init__(self, code, value):
        self.status_code, self.value = code, value
    def json(self):
        return self.value


class AccountDeletionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.accounts = Accounts({'FINDZIA_ACCOUNT_DB':str(Path(self.temp.name)/'accounts.sqlite'),
                                  'FINDZIA_ACCOUNT_API_URL':'https://api.findzia.com',
                                  'FINDZIA_ACCOUNT_DATA_KEY':Fernet.generate_key().decode()})
        self.credits = Credits(self.accounts, {'FINDZIA_SPACES_PRICING_ENABLED':'true'})
        self.addCleanup(lambda: asyncio.run(self.credits.runtime.close()))
        self.app = FastAPI()
        self.app.state.findzia_credits = self.credits
        self.listings = Listings(str(Path(self.temp.name)/'listings.sqlite'))
        self.listings.initialize()
        self.calls, self.room_ids = [], ['a'*24]
        self.space_status = 200
        self.service = AccountDeletion(self.app, self.credits, self.listings,
                                       {'FINDZIA_SPACES_ENGINE_KEY':'k'*40}, transport=self.post)
        self.token = self.add_member('member-one')
        self.other = self.add_member('member-two')

    def add_member(self, member, provider='google'):
        token = secrets.token_urlsafe(48)
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_members(id,provider,subject,email,name,phone,created) VALUES(?,?,?,?,?,?,?)',
                       (member, provider, member, member+'@example.invalid', 'Private name', '+96512345678', int(time.time())))
            db.execute('INSERT INTO fz_sessions VALUES(?,?,?)', (digest(token), member, int(time.time())+43200))
        return token

    def post(self, url, **kwargs):
        self.calls.append((url, kwargs))
        if url == SPACES_URL:
            raw, headers = kwargs['data'], kwargs['headers']
            expected = hmac.new(b'k'*40, (headers['X-Findzia-Spaces-Time']+'\n'
                                +headers['X-Findzia-Spaces-Nonce']+'\n').encode()+raw, hashlib.sha256).hexdigest()
            self.assertEqual(expected, headers['X-Findzia-Spaces-Signature'])
            self.assertFalse(kwargs['allow_redirects'])
            return Response(self.space_status, {'ok':True, 'deleted_room_ids':self.room_ids,
                                                'error':'ROOM_ERASURE_BUSY' if self.space_status==409 else 'unavailable'})
        self.assertEqual(url, 'https://appleid.apple.com/auth/revoke')
        return Response(200, {})

    def prepared(self, token=None, **body):
        return self.service.prepare(token or self.token, body)

    def finish(self, p, token=None, **body):
        return self.service.delete(token or self.token, dict(confirm=True, confirmation_token=p['confirmation_token'], **body))

    def problem(self, status, code, call):
        with self.assertRaises(HTTPException) as caught:
            call()
        self.assertEqual((caught.exception.status_code, caught.exception.detail), (status, code))

    def test_confirmation_is_bound_to_exact_session_and_never_client_member(self):
        p = self.prepared(member_id='member-two', email='member-two@example.invalid')
        self.assertEqual(p['member_id'], 'member-one')
        self.problem(409, 'account_deletion_confirmation_expired', lambda:self.finish(p, self.other))
        self.problem(400, 'account_deletion_confirmation_required',
                     lambda:self.service.delete(self.token, dict(confirmation_token=p['confirmation_token'], confirm=False)))
        self.assertEqual(self.accounts.member(self.other)['id'], 'member-two')

    def test_success_erases_profile_sessions_and_is_retryable_after_lost_response(self):
        p = self.prepared()
        receipt = self.finish(p)
        self.assertTrue(receipt['deleted'])
        self.assertEqual(receipt['member_id'], 'member-one')
        self.assertEqual(receipt['deleted_room_ids'], self.room_ids)
        self.problem(401, 'session_expired', lambda:self.accounts.member(self.token))
        self.assertEqual(self.accounts.member(self.other)['id'], 'member-two')
        self.assertEqual(self.finish(p), receipt)
        self.assertEqual(self.prepared(), receipt)
        with self.accounts.connect() as db:
            row = db.execute('SELECT * FROM fz_account_deletions').fetchone()
            self.assertEqual((row['member'],row['members'],row['payload'],row['local_guest']), ('','[]','',''))
            self.assertNotIn(self.token, str(dict(row)))

    def test_guest_owned_by_different_member_is_excluded(self):
        guest = self.credits.guest(secrets.token_hex(16))
        self.credits.link_guest('member-two', guest['guest_token'])
        p = self.prepared(guest_token=guest['guest_token'])
        receipt = self.finish(p)
        self.assertFalse(receipt['guest_deleted'])
        self.assertEqual(receipt['deleted_member_ids'], ['member-one'])
        self.assertTrue(self.credits.guest_member(guest['guest_token'])['guest'])

    def test_current_guest_is_erased_but_other_device_guest_flag_is_not_claimed(self):
        guest = self.credits.guest(secrets.token_hex(16))
        guest_id = self.credits.guest_member(guest['guest_token'])['id']
        self.credits.link_guest('member-one', guest['guest_token'])
        p = self.prepared()
        receipt = self.finish(p)
        self.assertIn(guest_id, receipt['deleted_member_ids'])
        self.assertFalse(receipt['guest_deleted'])  # no local guest token was submitted

    def test_submitted_owned_guest_reports_local_cleanup(self):
        guest = self.credits.guest(secrets.token_hex(16))
        p = self.prepared(guest_token=guest['guest_token'])
        receipt = self.finish(p)
        self.assertTrue(receipt['guest_deleted'])
        self.problem(401, 'guest_session_expired', lambda:self.credits.guest_member(guest['guest_token']))

    def test_guest_alone_cannot_delete_linked_member_or_transferred_credit(self):
        guest = self.credits.guest(secrets.token_hex(16))
        self.credits.link_guest('member-two', guest['guest_token'])
        before = self.credits.status('member-two')['remaining']
        p = self.prepared(guest['guest_token'])
        receipt = self.finish(p, guest['guest_token'])
        self.assertNotIn('member-two', receipt['deleted_member_ids'])
        self.assertEqual(self.accounts.member(self.other)['id'], 'member-two')
        self.assertEqual(self.credits.status('member-two')['remaining'], before)

    def test_remote_outage_fences_account_then_resumes_without_plaintext_cookie(self):
        p = self.prepared()
        self.space_status = 503
        self.problem(503, 'account_deletion_pending', lambda:self.finish(p, spaces_session='private-room-cookie'))
        self.problem(409, 'account_deletion_pending', lambda:self.accounts.member(self.token))
        with self.accounts.connect() as db:
            row = db.execute('SELECT * FROM fz_account_deletions').fetchone()
            self.assertNotIn('private-room-cookie', row['payload'])
            operation = row['id']
        self.space_status = 200
        receipt = self.service.process(operation)
        self.assertTrue(receipt['deleted'])
        self.assertEqual(self.prepared(), receipt)

    def test_preexisting_busy_search_and_remote_busy_do_not_erase_account(self):
        self.credits.claim('member-one', secrets.token_hex(16))
        self.credits.reserve('member-one', secrets.token_hex(16), '/api/search/stream')
        p = self.prepared()
        self.problem(409, 'account_busy', lambda:self.finish(p))
        self.assertFalse(self.calls)
        self.assertEqual(self.accounts.member(self.token)['id'], 'member-one')
        with self.accounts.connect() as db:
            db.execute("UPDATE fz_credit_requests SET state='spent' WHERE member='member-one'")
        self.space_status = 409
        self.problem(409, 'account_busy', lambda:self.finish(p))
        self.assertEqual(self.accounts.member(self.token)['id'], 'member-one')
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_erasing_members').fetchone()[0], 0)

    def test_expired_or_revoked_session_cannot_confirm_prepared_request(self):
        p = self.prepared()
        self.accounts.logout(self.token)
        self.problem(401, 'session_expired', lambda:self.finish(p))

    def test_apple_token_encrypted_then_revoked_before_erasure(self):
        token = self.add_member('apple-member', 'apple')
        with self.accounts.connect() as db:
            remember_apple_token(db, 'apple-member', {'refresh_token':'secret-refresh'}, self.accounts.data_cipher)
            stored = db.execute("SELECT encrypted FROM fz_provider_tokens WHERE member='apple-member'").fetchone()[0]
            self.assertNotIn('secret-refresh', stored)
        p = self.prepared(token)
        with patch.object(self.accounts, 'apple_secret', return_value='test-client-secret'):
            receipt = self.finish(p, token)
        revoke = [data for url,data in self.calls if '/auth/revoke' in url][0]
        self.assertEqual(revoke['data']['token'], 'secret-refresh')
        self.assertEqual(revoke['data']['token_type_hint'], 'refresh_token')
        self.assertFalse(receipt['apple_revocation_required'])
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_provider_tokens').fetchone()[0], 0)

    def test_legacy_apple_missing_token_does_not_block_deletion(self):
        token = self.add_member('old-apple', 'apple')
        receipt = self.finish(self.prepared(token), token)
        self.assertTrue(receipt['apple_revocation_required'])
        self.problem(401, 'session_expired', lambda:self.accounts.member(token))

    def test_room_cleanup_proof_survives_later_provider_outage(self):
        p = self.prepared()
        with patch.object(self.service, '_revoke_apple', side_effect=HTTPException(503, 'account_deletion_pending')):
            self.problem(503, 'account_deletion_pending', lambda:self.finish(p))
        with self.accounts.connect() as db:
            row = db.execute('SELECT * FROM fz_account_deletions').fetchone()
            self.assertTrue(row['rooms_done'])
            operation = row['id']
        self.calls.clear()
        self.space_status = 503  # The successful remote stage must not run again.
        receipt = self.service.process(operation)
        self.assertEqual(receipt['deleted_room_ids'], ['a'*24])
        self.assertFalse(self.calls)

    def test_other_preparations_and_settlement_files_are_removed(self):
        extra = secrets.token_urlsafe(48)
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_sessions VALUES(?,?,?)', (digest(extra),'member-one',int(time.time())+3600))
        self.prepared(extra)
        self.credits.runtime.journal.save('member-one', 'a'*32, True)
        self.credits.runtime.journal.save('member-two', 'b'*32, True)
        receipt = self.finish(self.prepared())
        self.assertTrue(receipt['deleted'])
        self.assertIsNone(self.credits.runtime.journal.read('member-one', 'a'*32))
        self.assertIsNotNone(self.credits.runtime.journal.read('member-two', 'b'*32))
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_account_deletions').fetchone()[0], 1)

    def test_legacy_cookie_only_deletion_has_no_member_or_guest_creation(self):
        receipt = self.service.delete_legacy_guest(dict(confirm=True, request_id='b'*32, spaces_session='signed-cookie'))
        self.assertEqual(receipt['member_id'], 'local-guest')
        request = json.loads(self.calls[-1][1]['data'])
        self.assertEqual(request['member_ids'], [])
        self.assertEqual(request['billing_requests'], [])
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_members').fetchone()[0], 2)
        self.problem(400, 'account_deletion_confirmation_required',
                     lambda:self.service.delete_legacy_guest(dict(confirm=True, request_id='b'*32)))

    def test_pending_state_stops_late_search_admission(self):
        self.credits.claim('member-one', secrets.token_hex(16))
        p = self.prepared()
        self.space_status = 503
        self.problem(503, 'account_deletion_pending', lambda:self.finish(p))
        self.problem(409, 'account_deletion_pending',
                     lambda:self.credits.reserve('member-one', secrets.token_hex(16), '/api/search/stream'))

    def test_pending_state_stops_legacy_guest_trial_migration(self):
        device = secrets.token_hex(16)
        self.credits.claim('member-one', device)
        p = self.prepared()
        self.space_status = 503
        self.problem(503, 'account_deletion_pending', lambda:self.finish(p))
        self.problem(409, 'account_deletion_pending', lambda:self.credits.guest(device))
        with self.accounts.connect() as db:
            self.assertEqual(db.execute("SELECT member FROM fz_credit_grants WHERE id='trial:member-one'").fetchone()[0], 'member-one')

    def test_expired_optional_cookie_is_dropped_without_unfencing_forever(self):
        original = self.post
        def expired_cookie(url, **kwargs):
            if url == SPACES_URL and json.loads(kwargs['data']).get('spaces_session'):
                return Response(401, {'error':'INVALID_SPACES_SESSION'})
            return original(url, **kwargs)
        self.service.transport = expired_cookie
        receipt = self.finish(self.prepared(), spaces_session='old-cookie')
        self.assertTrue(receipt['deleted'])
        self.assertNotIn('spaces_session', json.loads(self.calls[-1][1]['data']))

    def test_remote_input_limits_are_rejected_before_fencing(self):
        p = self.prepared()
        self.problem(400, 'invalid_request', lambda:self.finish(p, spaces_session='x'*513))
        self.assertEqual(self.accounts.member(self.token)['id'], 'member-one')


if __name__ == '__main__':
    unittest.main()
