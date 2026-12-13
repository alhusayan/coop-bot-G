"""Native device trials use temporary SQLite files and no provider/network calls."""
import asyncio
import os
import tempfile
import time
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from findzia_accounts import Accounts
from findzia_billing import Credits, install_billing
from findzia_erasure_store import erase_members


class IOSGuestTrialTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.accounts = Accounts({'FINDZIA_ACCOUNT_DB': str(Path(self.tmp.name) / 'accounts.sqlite'),
                                  'FINDZIA_ACCOUNT_API_URL': 'https://api.findzia.com'})

    def credits(self, spaces=True, **config):
        c = Credits(self.accounts, {'FINDZIA_SPACES_PRICING_ENABLED': str(spaces).lower(), **config})
        self.addCleanup(lambda: asyncio.run(c.runtime.close()))
        return c

    def old_web(self):
        # Simulate a grant issued before web and iOS shared the same allowance.
        return self.credits(FINDZIA_IOS_TRIAL_FREE_SEARCHES='2')

    def member(self, provider='google'):
        member = uuid.uuid4().hex
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_members(id,provider,subject,email,name,created) VALUES(?,?,?,?,?,?)',
                       (member, provider, member, '', '', int(time.time())))
        return member

    def guest(self, c, device=None, client='ios'):
        device = device or uuid.uuid4().hex
        data = c.guest(device, client)
        return device, c.guest_member(data['guest_token'])['id'], data['guest_token']

    def search(self, c, member, success=True):
        rid = uuid.uuid4().hex
        c.reserve(member, rid, '/api/search/image/stream')
        c.finish(member, rid, success)
        return rid

    def problem(self, code, detail, action):
        with self.assertRaises(HTTPException) as raised:
            action()
        self.assertEqual((raised.exception.status_code, raised.exception.detail), (code, detail))

    def stored(self):
        with self.accounts.connect() as db:
            return tuple(db.iterdump())

    def grant(self, member, kind='trial'):
        with self.accounts.connect() as db:
            return dict(db.execute('SELECT * FROM fz_credit_grants WHERE member=? AND kind=? AND revoked=0',
                                   (member, kind)).fetchone())

    def add_paid(self, member, quantity=80):
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_credit_grants VALUES(?,?,?,?,?,?,?,?,0)',
                       ('paid:'+member, member, 'pack', 'space_app_review', quantity, quantity, int(time.time()), None))

    def test_preview_is_read_only_and_web_and_native_share_category_limits(self):
        for spaces in (False, True):
            with self.subTest(spaces=spaces):
                c = self.credits(spaces)
                before = self.stored()
                expected = dict(ok=True, free_searches=5, free_searches_total=5, trial_linked=False, preview=True)
                self.assertEqual(c.guest_trial_status(uuid.uuid4().hex, 'ios'), expected)
                self.assertEqual(self.stored(), before)
                config = c.public_config()
                self.assertEqual(config['free_searches'], 5 if spaces else 10)
                self.assertEqual(config['trial_credits'], 13 if spaces else 10)
                if spaces:
                    self.assertEqual(c.guest_trial_status(uuid.uuid4().hex), expected)
                    self.assertEqual(self.stored(), before)
                self.assertEqual(config['ios_free_searches'], 5)

    def test_five_successes_exhaust_native_searches_but_preserve_designs_and_paid_grants(self):
        for spaces in (False, True):
            with self.subTest(spaces=spaces):
                c = self.credits(spaces)
                device, member, _ = self.guest(c)
                self.assertEqual(c.status(member, 'ios')['free_searches'], 5)
                for used in range(1, 6):
                    self.search(c, member)
                    self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches'], 5-used)
                self.problem(402, 'credits_exhausted', lambda: self.search(c, member))
                if spaces:
                    self.assertEqual(c.status(member, 'ios')['free_designs'], 3)
                self.add_paid(member)
                self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches'], 0)
                self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches_total'], 5)
                self.assertEqual(self.grant(member, 'pack')['remaining'], 80)

    def test_empty_and_failed_searches_refund_once(self):
        c = self.credits()
        device, member, _ = self.guest(c)
        for _ in range(8):
            rid = self.search(c, member, False)
            c.finish(member, rid, False)
        self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches'], 5)
        self.search(c, member)
        self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches'], 4)

    def test_reopening_same_device_and_switching_client_marker_never_regrants(self):
        for spaces in (False, True):
            with self.subTest(spaces=spaces):
                c = self.credits(spaces)
                device, member, token = self.guest(c)
                self.search(c, member)
                again = self.credits(spaces)
                self.assertEqual(again.guest(device)['guest_token'], token)
                self.assertEqual(again.guest(device, 'ios')['guest_token'], token)
                self.assertEqual(again.status(member, 'ios')['free_searches'], 4)
                self.assertEqual(again.status(member, 'ios')['free_searches_total'], 5)
                with self.accounts.connect() as db:
                    self.assertEqual(db.execute("SELECT COUNT(*) FROM fz_credit_grants WHERE member=? AND kind='trial'", (member,)).fetchone()[0], 1)

    def test_old_two_search_trial_upgrades_total_once_preserving_active_and_spent_searches(self):
        c = self.credits()
        device, member, _ = self.guest(self.old_web(), client=None)
        self.add_paid(member)
        paid_before = self.grant(member, 'pack')
        self.search(c, member)
        active = uuid.uuid4().hex
        c.reserve(member, active, '/api/search/image/stream')
        before = self.stored()
        self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches'], 0)
        self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches_total'], 2)
        self.assertEqual(self.stored(), before)
        upgraded = c.guest(device, 'ios')
        self.assertEqual((upgraded['free_searches'], upgraded['free_searches_total']), (3, 5))
        self.assertEqual(self.grant(member)['quantity'], 13)
        self.assertEqual(self.grant(member, 'pack'), paid_before)
        c.finish(member, active, False)
        restarted = self.credits()
        self.assertEqual(restarted.guest(device, 'ios')['free_searches'], 4)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM fz_credit_ledger WHERE member=? AND reason='ios_trial_search_allowance'", (member,)).fetchone()[0], 1)

    def test_exhausted_old_trial_adds_only_the_remaining_three_searches(self):
        c = self.credits()
        device, member, _ = self.guest(self.old_web(), client=None)
        self.search(c, member)
        self.search(c, member)
        self.assertEqual(c.guest(device, 'ios')['free_searches'], 3)
        for _ in range(3):
            self.search(c, member)
        self.assertEqual(c.guest(device, 'ios')['free_searches'], 0)
        self.problem(402, 'credits_exhausted', lambda: self.search(c, member))

    def test_budget_limits_preview_temporarily_and_does_not_reset_old_allowance(self):
        c = self.credits(FINDZIA_TRIAL_BUDGET_CREDITS='12')
        device, member, _ = self.guest(self.old_web(), client=None)
        before = self.stored()
        self.problem(429, 'trial_budget_reached', lambda: c.guest_trial_status(uuid.uuid4().hex, 'ios'))
        self.assertEqual(self.stored(), before)
        self.assertEqual(c.guest(device, 'ios')['free_searches_total'], 2)
        self.assertEqual(self.grant(member)['quantity'], 7)
        c.trial_budget = 13
        c.upgrade_trial(member, 'ios')
        self.assertEqual(c.status(member, 'ios')['free_searches_total'], 5)

    def test_sign_in_transfers_remaining_trial_without_new_allocation_or_guest_account_data(self):
        c = self.credits()
        device, guest, token = self.guest(c)
        self.search(c, guest)
        self.search(c, guest)
        member = self.member()
        self.add_paid(member)
        self.assertTrue(c.link_guest(member, token))
        c.claim(member, device, 'ios')
        c.claim(member, uuid.uuid4().hex, 'ios')
        self.assertEqual(c.status(member, 'ios')['free_searches'], 3)
        self.assertEqual(c.status(member, 'ios')['free_searches_total'], 5)
        self.assertEqual(c.guest_trial_status(device, 'ios'),
                         dict(ok=True, free_searches=0, free_searches_total=0, trial_linked=True, preview=False))
        self.assertEqual(self.grant(member, 'pack')['remaining'], 80)

    def test_deletion_keeps_device_ineligible_without_recreating_account_during_preview(self):
        c = self.credits()
        device, member, _ = self.guest(c)
        with self.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            erase_members(db, [member], int(time.time()))
        before = self.stored()
        self.assertEqual(c.guest_trial_status(device, 'ios'),
                         dict(ok=True, free_searches=0, free_searches_total=0, trial_linked=False, preview=False))
        self.assertEqual(self.stored(), before)
        self.assertEqual(c.guest(device, 'ios')['free_searches'], 0)
        self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches_total'], 0)

    def test_pending_deletion_blocks_preview_and_upgrade(self):
        c = self.credits()
        device, member, _ = self.guest(self.old_web(), client=None)
        with self.accounts.connect() as db:
            db.execute('INSERT INTO fz_erasing_members VALUES(?,?,?)', (member, 'pending-test', int(time.time())))
        before = self.stored()
        self.problem(409, 'account_deletion_pending', lambda: c.guest_trial_status(device, 'ios'))
        self.problem(409, 'account_deletion_pending', lambda: c.upgrade_trial(member, 'ios'))
        self.assertEqual(self.stored(), before)

    def test_revoked_and_expired_trials_are_not_upgraded(self):
        c = self.credits()
        for expired in (False, True):
            with self.subTest(expired=expired):
                device, member, _ = self.guest(self.old_web(), client=None)
                with self.accounts.connect() as db:
                    if expired:
                        db.execute('UPDATE fz_credit_grants SET expires=? WHERE member=?', (int(time.time())-1, member))
                    else:
                        db.execute('UPDATE fz_credit_grants SET revoked=1 WHERE member=?', (member,))
                before = self.stored()
                c.upgrade_trial(member, 'ios')
                self.assertEqual(self.stored(), before)
                self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches'], 0)

    def test_mixed_old_and_new_category_grants_merge_without_minting_or_paid_change(self):
        for own_client, guest_client, expected in [('ios', None, 4), (None, 'ios', 1)]:
            with self.subTest(own=own_client, guest=guest_client):
                c = self.credits()
                member = self.member()
                (c if own_client else self.old_web()).claim(member, uuid.uuid4().hex, own_client)
                self.add_paid(member)
                _, guest, token = self.guest(c if guest_client else self.old_web(), client=guest_client)
                self.search(c, guest)
                paid_before = self.grant(member, 'pack')
                self.assertTrue(c.link_guest(member, token))
                self.assertEqual(c.status(member, 'ios')['free_searches'], expected)
                self.assertEqual(c.status(member, 'ios')['free_designs'], 3)
                self.assertEqual(self.grant(member, 'pack'), paid_before)

    def test_grandfathered_ten_search_grant_preserves_capacity_and_web_count_semantics(self):
        legacy = self.credits(False)
        device, member, token = self.guest(legacy, client=None)
        self.search(legacy, member)
        self.search(legacy, member)
        self.assertEqual(legacy.guest(device, 'ios')['free_searches_total'], 10)
        c = self.credits(True)
        data = c.guest(device, 'ios')
        self.assertEqual((data['free_searches'], data['free_searches_total']), (8, 10))
        web = c.status(member)
        self.assertEqual((web['free_searches'], web['flexible_remaining']), (0, 16))
        owner = self.member()
        c.claim(owner, uuid.uuid4().hex, 'ios')
        self.assertTrue(c.link_guest(owner, token))
        self.assertEqual(c.status(owner, 'ios')['free_searches'], 3)
        self.assertEqual(c.status(owner, 'ios')['free_designs'], 3)

    def test_merge_keeps_combined_consumption_when_old_trial_upgrade_is_budget_delayed(self):
        for old_used, guest_used, expected in [(0, 5, 0), (2, 2, 1), (2, 5, 0)]:
            with self.subTest(old_used=old_used, guest_used=guest_used):
                c = self.credits()
                member = self.member()
                self.old_web().claim(member, uuid.uuid4().hex)
                for _ in range(old_used):
                    self.search(c, member)
                device, guest, token = self.guest(c)
                for _ in range(guest_used):
                    self.search(c, guest)
                self.add_paid(member)
                paid_before = self.grant(member, 'pack')
                with self.accounts.connect() as db:
                    allocated = db.execute("SELECT SUM(quantity) FROM fz_credit_grants WHERE kind='trial'").fetchone()[0]
                c.trial_budget = allocated
                self.assertTrue(c.link_guest(member, token))
                c.claim(member, device, 'ios')
                self.assertEqual(c.status(member, 'ios')['free_searches'], 0)
                self.assertEqual(c.status(member, 'ios')['free_searches_total'], 2)
                c.trial_budget += 6
                c.claim(member, device, 'ios')
                self.assertEqual(c.status(member, 'ios')['free_searches'], expected)
                self.assertEqual(c.status(member, 'ios')['free_searches_total'], 5)
                c.claim(member, device, 'ios')
                self.assertEqual(c.status(member, 'ios')['free_searches'], expected)
                self.assertEqual(self.grant(member, 'pack'), paid_before)
                self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches'], 0)

    def test_native_count_is_configurable_and_registration_is_concurrently_idempotent(self):
        c = self.credits(FINDZIA_IOS_TRIAL_FREE_SEARCHES='6')
        device = uuid.uuid4().hex
        self.assertEqual(c.guest_trial_status(device, 'ios')['free_searches_total'], 6)
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda _: c.guest(device, 'ios'), range(2)))
        self.assertEqual(responses[0]['guest_token'], responses[1]['guest_token'])
        self.assertEqual(responses[0]['free_searches'], 6)
        with self.accounts.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM fz_guests').fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM fz_credit_grants WHERE kind='trial'").fetchone()[0], 1)

    def test_legacy_account_trial_moved_to_guest_keeps_merged_consumption_overflow(self):
        c = self.credits()
        old_member = self.member()
        old_device = uuid.uuid4().hex
        self.old_web().claim(old_member, old_device)
        device, guest, token = self.guest(c)
        for _ in range(5):
            self.search(c, guest)
        destination = self.member()
        c.claim(destination, uuid.uuid4().hex, 'ios')
        with self.accounts.connect() as db:
            c.trial_budget = db.execute("SELECT SUM(quantity) FROM fz_credit_grants WHERE kind='trial'").fetchone()[0]
        self.assertTrue(c.link_guest(old_member, token))
        c.claim(old_member, device, 'ios')
        self.assertEqual(c.status(old_member, 'ios')['free_searches_total'], 2)
        moved = c.guest(old_device, 'ios')
        self.assertEqual(moved['free_searches'], 0)
        self.assertTrue(c.link_guest(destination, moved['guest_token']))
        self.assertEqual(c.status(destination, 'ios')['free_searches'], 0)
        self.assertEqual(c.status(destination, 'ios')['free_searches_total'], 5)

    def test_existing_web_trial_adds_only_the_difference_once_for_guest_and_member(self):
        old, current = self.old_web(), self.credits()
        device, guest, token = self.guest(old, client=None)
        self.search(old,guest)
        rid = uuid.uuid4().hex
        old.reserve(guest,rid,'/internal/spaces/design')
        old.finish(guest,rid,True)
        with ThreadPoolExecutor(max_workers=2) as pool:
            snapshots = list(pool.map(lambda _: current.guest(device), range(2)))
        for data in snapshots:
            self.assertEqual((data['free_designs'],data['free_searches'],data['remaining']),(2,4,10))
        self.assertEqual(current.guest(device,'ios')['free_searches'],4)
        member = self.member()
        old.claim(member,uuid.uuid4().hex)
        self.search(old,member)
        self.search(old,member)
        self.add_paid(member)
        paid = self.grant(member,'pack')
        self.assertTrue(current.link_guest(member,token))
        for client in (None,'ios',None):
            current.claim(member,device,client)
            data = current.status(member,client)
            self.assertEqual((data['free_designs'],data['free_searches']),(2,2))
        self.assertEqual(self.grant(member,'pack'),paid)
        self.assertEqual(current.guest(device)['free_searches'],0)

    def test_real_routes_pass_native_marker_and_preview_has_no_bearer_or_pii(self):
        app = FastAPI()
        with patch.dict(os.environ, {'FINDZIA_SPACES_PRICING_ENABLED': 'true'}, clear=True):
            install_billing(app, self.accounts)
        device = uuid.uuid4().hex
        headers = {'Origin': 'https://findzia.com'}
        with TestClient(app) as client:
            before = self.stored()
            r = client.post('/api/billing/guest/status', json={'device_id': device, 'client': 'ios'}, headers=headers)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json(), dict(ok=True, free_searches=5, free_searches_total=5, trial_linked=False, preview=True))
            self.assertEqual(self.stored(), before)
            guest = client.post('/api/billing/guest', json={'device_id': device, 'client': 'ios'}, headers=headers)
            self.assertEqual(guest.status_code, 200)
            self.assertEqual(guest.json()['free_searches'], 5)
            token = guest.json()['guest_token']
            status = client.post('/api/billing/status', json={'device_id': device, 'client': 'ios'},
                                 headers={**headers, 'Authorization': 'Bearer '+token})
            self.assertEqual(status.status_code, 200)
            self.assertEqual((status.json()['free_searches'], status.json()['free_searches_total'], status.json()['preview']), (5, 5, False))
            preview = client.post('/api/billing/guest/status', json={'device_id': device, 'client': 'ios'}, headers=headers)
            self.assertEqual(set(preview.json()), {'ok', 'free_searches', 'free_searches_total', 'trial_linked', 'preview'})
            self.assertNotIn(token, preview.text)
            web_device = uuid.uuid4().hex
            web = client.post('/api/billing/guest', json={'device_id': web_device}, headers=headers).json()
            self.assertEqual((web['free_designs'],web['free_searches'],web['remaining']), (3,5,13))
            old_device = uuid.uuid4().hex
            old_guest = self.old_web().guest(old_device)
            self.assertEqual(old_guest['free_searches'], 2)
            before = self.stored()
            old_preview = client.post('/api/billing/guest/status', json={'device_id': old_device, 'client': 'ios'}, headers=headers)
            self.assertEqual(old_preview.json()['free_searches_total'], 2)
            self.assertEqual(self.stored(), before)
            upgraded = client.post('/api/billing/status', json={'device_id': old_device},
                                    headers={**headers, 'Authorization': 'Bearer '+old_guest['guest_token']})
            self.assertEqual(upgraded.status_code, 200)
            self.assertEqual(upgraded.json()['free_searches_total'], 5)


if __name__ == '__main__':
    unittest.main()
