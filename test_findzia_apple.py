import asyncio
import tempfile
import time
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
from fastapi import HTTPException
from findzia_accounts import Accounts
from findzia_billing import Credits, fingerprint
from findzia_apple import ApplePurchases, BUNDLE_ID

class AppleCredits(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.a=Accounts({'FINDZIA_ACCOUNT_DB':str(Path(self.tmp.name)/'db'),'FINDZIA_ACCOUNT_API_URL':'https://api.findzia.com'})
        self.c=Credits(self.a,{'FINDZIA_SPACES_PRICING_ENABLED':'true'})
        self.addCleanup(lambda:asyncio.run(self.c.runtime.close()))
        self.member='member-apple';self.other='member-google'
        with self.a.connect() as db:
            for m in (self.member,self.other):
                db.execute('INSERT INTO fz_members(id,provider,subject,email,name,created) VALUES(?,?,?,?,?,?)',(m,'apple',m,'','Customer',int(time.time())))
        self.service=ApplePurchases(self.c,{'FINDZIA_IAP_ENABLED':'true','FINDZIA_IAP_APP_APPLE_ID':'1234567890'})
        self.token=self.service.context(self.member)['app_account_token']
    def txn(self,**kw):
        return SimpleNamespace(**(dict(bundleId=BUNDLE_ID,environment='Production',transactionId='10000000001',
            productId='com.findzia.spaces.credits30',type='Consumable',quantity=1,inAppOwnershipType='PURCHASED',
            purchaseDate=int(time.time()*1000),appAccountToken=self.token,revocationDate=None)|kw))
    def paid(self):return self.c.status(self.member)['paid_remaining']
    def reject(self,txn,code=400,member=None):
        with self.assertRaises(HTTPException) as e:self.service.apply(txn,expected_member=member or self.member)
        self.assertEqual(e.exception.status_code,code)
    def test_real_verifier_rejects_forged_signature(self):
        import base64,json
        def b(x):return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
        fake=b({'alg':'none'})+'.'+b({'bundleId':BUNDLE_ID,'environment':'Production','productId':'com.findzia.spaces.credits30','appAccountToken':self.token})+'.'
        with self.assertRaises(HTTPException):self.service.deliver(self.member,fake)
        self.assertEqual(self.paid(),0)
    def test_retries_and_parallel_delivery_grant_once(self):
        with ThreadPoolExecutor(max_workers=8) as pool:
            result=list(pool.map(lambda _:self.service.apply(self.txn(),expected_member=self.member),range(16)))
        self.assertEqual(result.count('credited'),1);self.assertEqual(self.paid(),30)
        with self.a.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM fz_credit_ledger WHERE reason='apple_verified_purchase'").fetchone()[0],1)
            self.assertIsNone(db.execute('SELECT expires FROM fz_credit_grants').fetchone()[0])
    def test_all_three_packs(self):
        for i,n in enumerate((30,80,180)):
            self.service.apply(self.txn(transactionId=str(101+i),productId=f'com.findzia.spaces.credits{n}'),expected_member=self.member)
        self.assertEqual(self.paid(),290)
    def test_product_bundle_type_quantity_and_owner_are_checked(self):
        for values in [dict(productId='invented'),dict(bundleId='evil.bundle'),dict(type='Auto-Renewable Subscription'),dict(quantity=2),dict(inAppOwnershipType='FAMILY_SHARED'),dict(appAccountToken='not-uuid'),dict(transactionId='../bad'),dict(purchaseDate=int((time.time()+600)*1000))]:
            self.reject(self.txn(**values))
        self.reject(self.txn(),409,member=self.other);self.assertEqual(self.paid(),0)
    def test_sandbox_is_denied_without_explicit_member_allowlist(self):
        self.reject(self.txn(environment='Sandbox'),403)
        self.service.test_members.add(self.member)
        self.assertEqual(self.service.apply(self.txn(environment='Sandbox'),expected_member=self.member),'credited')
        self.assertEqual(self.paid(),30)
    def test_refund_before_purchase_blocks_all_replays(self):
        self.service.apply(self.txn(),revoke=True)
        self.assertEqual(self.service.apply(self.txn(),expected_member=self.member),'revoked')
        self.assertEqual(self.paid(),0)
    def test_refund_revokes_remaining_and_duplicate_refund_is_noop(self):
        self.service.apply(self.txn(),expected_member=self.member)
        rid=uuid.uuid4().hex
        self.c.space_policy.reserve(self.member,[rid],'/internal/spaces/design');self.c.finish(self.member,rid,True)
        self.assertEqual(self.paid(),29)
        for _ in range(3):self.service.apply(self.txn(),revoke=True)
        self.assertEqual(self.paid(),0)
        with self.a.connect() as db:self.assertEqual(db.execute("SELECT delta FROM fz_credit_ledger WHERE reason='apple_refund'").fetchall()[0][0],-29)
    def test_refund_cannot_race_late_delivery(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(lambda revoke:self.service.apply(self.txn(),expected_member=self.member,revoke=revoke),(False,True)))
        self.assertEqual(self.paid(),0)
        self.assertEqual(self.service.apply(self.txn()),'revoked')
    def test_configuration_is_closed_by_default_and_tokens_are_stable(self):
        closed=ApplePurchases(self.c,{})
        self.assertFalse(closed.context(self.member)['enabled'])
        self.assertEqual(self.service.context(self.member)['app_account_token'],self.token)
        self.assertNotEqual(self.service.context(self.other)['app_account_token'],self.token)
    def test_signed_refund_notification_uses_verified_nested_transaction(self):
        notification=SimpleNamespace(notificationType='REFUND',data=SimpleNamespace(environment='Production',signedTransactionInfo='nested'))
        self.service.verify=Mock(side_effect=[notification,self.txn()])
        self.assertTrue(self.service.notification('outer')['ok'])
        self.assertEqual(self.service.apply(self.txn()),'revoked')
        self.assertEqual(self.service.verify.call_args_list[0].kwargs,{'notification':True})
    def test_http_routes_require_origin_and_authenticated_account(self):
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        from findzia_apple import install_apple
        from findzia_accounts import digest
        from unittest.mock import patch
        token='test-session-token'
        with self.a.connect() as db:
            db.execute('INSERT INTO fz_sessions VALUES(?,?,?)',(digest(token),self.member,int(time.time())+3600))
        app=FastAPI()
        with patch.dict('os.environ',{'FINDZIA_IAP_APP_APPLE_ID':'1234567890','FINDZIA_IAP_ENABLED':'true'}):
            install_apple(app,self.c)
        with TestClient(app) as client:
            url='/api/billing/apple/context'
            self.assertEqual(client.post(url,json={}).status_code,403)
            self.assertEqual(client.post(url,json={},headers={'Origin':'https://findzia.com'}).status_code,401)
            headers={'Origin':'https://findzia.com','Authorization':'Bearer '+token}
            response=client.post(url,json={},headers=headers)
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.json()['app_account_token'],self.token)
            bad=client.post('/api/billing/apple/transactions',json={'signed_transaction':'forged'},headers=headers)
            self.assertEqual(bad.status_code,400)
            huge=client.post('/api/billing/apple/transactions',content='x'*70000,headers=headers)
            self.assertEqual(huge.status_code,413)
            self.assertEqual(self.paid(),0)

    def test_existing_transaction_cannot_change_pack(self):
        self.service.apply(self.txn())
        self.reject(self.txn(productId='com.findzia.spaces.credits180'),409)
        self.assertEqual(self.paid(),30)

    def test_deleted_account_blocks_old_and_late_signed_transactions(self):
        from findzia_erasure_store import erase_members
        self.service.apply(self.txn(), expected_member=self.member)
        with self.a.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            erase_members(db, [self.member], int(time.time()))
        self.assertEqual(self.service.apply(self.txn()), 'deleted_account')
        self.assertEqual(self.service.apply(self.txn(transactionId='10000000002')), 'deleted_account')
        self.assertEqual(self.service.apply(self.txn(), revoke=True), 'deleted_account')
        self.reject(self.txn(), 410, member=self.other)
        with self.a.connect() as db:
            self.assertIsNone(db.execute('SELECT 1 FROM fz_members WHERE id=?', (self.member,)).fetchone())
            self.assertIsNone(db.execute('SELECT 1 FROM fz_apple_transactions WHERE member=?', (self.member,)).fetchone())

    # Fictional identities only; never insert a real operator address or digest.
    relay_fixture = 'fixture-owner@privaterelay.appleid.com'

    def set_apple_identity(self, *, member=None, provider='apple', subject='verified-fixture-subject', email=None):
        with self.a.connect() as db:
            db.execute('UPDATE fz_members SET provider=?,subject=?,email=? WHERE id=?',
                       (provider,subject,self.relay_fixture if email is None else email,member or self.member))

    def owner_sandbox(self, **config):
        self.set_apple_identity()
        return ApplePurchases(self.c, {
            'FINDZIA_IAP_ENABLED': 'false',
            'FINDZIA_IAP_APP_APPLE_ID': '1234567890',
            'FINDZIA_IAP_SANDBOX_APPLE_EMAIL_HASHES': fingerprint(self.relay_fixture),
            **config,
        })

    def test_private_relay_hash_allows_context_and_verified_sandbox_delivery_once_with_live_off(self):
        service=self.owner_sandbox()
        self.assertFalse(service.live)
        context=service.context(self.member)
        self.assertTrue(context['enabled'])
        self.assertEqual(context['app_account_token'],self.token)
        self.assertFalse(service.context(self.other)['enabled'])
        # The real signature verifier is tested separately; exercise its verified
        # output through the same deliver/owner/transaction/ledger boundary.
        service.verify=Mock(return_value=self.txn(environment='Sandbox'))
        self.assertEqual(service.deliver(self.member,'verified-test-jws')['status'],'credited')
        self.assertEqual(service.deliver(self.member,'verified-test-jws')['status'],'already_credited')
        self.assertEqual(self.paid(),30)
        with self.a.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM fz_credit_ledger WHERE reason='apple_verified_purchase'").fetchone()[0],1)

    def test_private_relay_policy_denies_other_providers_subjects_and_addresses(self):
        service=self.owner_sandbox()
        cases=[
            dict(provider='google'), dict(provider='demo'), dict(provider='guest'),
            dict(subject=''), dict(subject='   '), dict(email=''),
            dict(email='different-fixture@privaterelay.appleid.com'),
            dict(email=self.relay_fixture+'.invalid'),
            dict(email='fixture-owner@private.icloud.com'),
            dict(email='fixture-owner@example.test'),
            dict(email='fixture-ow\u043der@privaterelay.appleid.com'),
        ]
        for identity in cases:
            with self.subTest(identity=identity):
                self.set_apple_identity(**identity)
                self.assertFalse(service.context(self.member)['enabled'])
                with self.assertRaises(HTTPException) as denied:
                    service.apply(self.txn(environment='Sandbox'),expected_member=self.member)
                self.assertEqual((denied.exception.status_code,denied.exception.detail),(403,'apple_sandbox_not_allowed'))
        self.assertEqual(self.paid(),0)

    def test_private_relay_hash_configuration_is_exact_and_malformed_values_fail_closed(self):
        digest=fingerprint(self.relay_fixture)
        for configured in ('', 'invalid', digest[:-1], digest+'0', 'sha256:'+digest):
            with self.subTest(configured=configured):
                service=self.owner_sandbox(FINDZIA_IAP_SANDBOX_APPLE_EMAIL_HASHES=configured)
                self.assertFalse(service.context(self.member)['enabled'])
        service=self.owner_sandbox(FINDZIA_IAP_SANDBOX_APPLE_EMAIL_HASHES=' invalid, '+digest.upper()+' , ')
        self.set_apple_identity(email='  '+self.relay_fixture.upper()+'  ')
        self.assertTrue(service.context(self.member)['enabled'])
        # Even an exact configured hash cannot authorize a non-relay email.
        service=self.owner_sandbox(FINDZIA_IAP_SANDBOX_APPLE_EMAIL_HASHES=fingerprint('fixture-owner@example.test'))
        self.set_apple_identity(email='fixture-owner@example.test')
        self.assertFalse(service.context(self.member)['enabled'])

    def test_private_relay_policy_rejects_unicode_before_lowercase_hash_matching(self):
        service=self.owner_sandbox(FINDZIA_IAP_SANDBOX_APPLE_EMAIL_HASHES=
                                  fingerprint('kelvin-fixture@privaterelay.appleid.com'))
        # U+212A lowercases to ASCII k, but the original identity is not ASCII.
        self.set_apple_identity(email='\u212aelvin-fixture@privaterelay.appleid.com')
        self.assertFalse(service.context(self.member)['enabled'])
        with self.assertRaises(HTTPException) as denied:
            service.apply(self.txn(environment='Sandbox'),expected_member=self.member)
        self.assertEqual((denied.exception.status_code,denied.exception.detail),(403,'apple_sandbox_not_allowed'))
        self.assertEqual(self.paid(),0)

    def test_private_relay_allowance_is_additive_to_existing_reviewer_member_ids(self):
        service=self.owner_sandbox(FINDZIA_IAP_SANDBOX_MEMBERS=self.other)
        self.set_apple_identity(member=self.other,provider='demo',subject='review-fixture',email='')
        self.assertEqual(service.test_members,{self.other})
        self.assertTrue(service.context(self.member)['enabled'])
        review=service.context(self.other)
        self.assertTrue(review['enabled'])
        self.assertNotEqual(review['app_account_token'],self.token)
        txn=self.txn(environment='Sandbox',appAccountToken=review['app_account_token'],
                     productId='com.findzia.spaces.credits80')
        self.assertEqual(service.apply(txn,expected_member=self.other),'credited')
        self.assertEqual(self.c.status(self.other)['paid_remaining'],80)
        self.assertEqual(self.paid(),0)

    def test_denied_context_does_not_create_account_mapping_and_verifiers_are_still_required(self):
        service=self.owner_sandbox()
        self.assertEqual(service.context(self.other),dict(enabled=False,app_account_token=None,product_ids=[]))
        with self.a.connect() as db:
            self.assertIsNone(db.execute('SELECT 1 FROM fz_apple_accounts WHERE member=?',(self.other,)).fetchone())
        missing=self.owner_sandbox(FINDZIA_IAP_APP_APPLE_ID='')
        self.assertFalse(missing.context(self.member)['enabled'])
        with self.assertRaises(HTTPException) as denied:
            missing.deliver(self.member,'x'*101)
        self.assertEqual((denied.exception.status_code,denied.exception.detail),(503,'apple_purchases_unavailable'))

    def test_private_relay_policy_preserves_account_binding_and_signature_validation(self):
        service=self.owner_sandbox()
        other_token=self.service.context(self.other)['app_account_token']
        with self.assertRaises(HTTPException) as wrong_owner:
            service.apply(self.txn(environment='Sandbox',appAccountToken=other_token),expected_member=self.member)
        self.assertEqual((wrong_owner.exception.status_code,wrong_owner.exception.detail),(409,'apple_account_mismatch'))
        with self.assertRaises(HTTPException) as unsigned:
            service.deliver(self.member,'x'*101)
        self.assertEqual(unsigned.exception.status_code,400)
        self.assertEqual(self.paid(),0)

    def test_private_relay_policy_rejects_pending_and_erased_accounts(self):
        from findzia_erasure_store import erase_members
        service=self.owner_sandbox()
        with self.a.connect() as db:
            db.execute('INSERT INTO fz_erasing_members VALUES(?,?,?)',(self.member,'pending-fixture',int(time.time())))
        for action in (lambda:service.context(self.member),
                       lambda:service.apply(self.txn(environment='Sandbox'),expected_member=self.member)):
            with self.assertRaises(HTTPException) as pending:
                action()
            self.assertEqual((pending.exception.status_code,pending.exception.detail),(409,'account_deletion_pending'))
        with self.a.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            erase_members(db,[self.member],int(time.time()))
        with self.assertRaises(HTTPException) as deleted:
            service.context(self.member)
        self.assertEqual(deleted.exception.status_code,401)
        with self.assertRaises(HTTPException) as late:
            service.apply(self.txn(environment='Sandbox'),expected_member=self.member)
        self.assertEqual((late.exception.status_code,late.exception.detail),(410,'apple_account_deleted'))

    def test_private_relay_policy_keeps_refund_before_delivery_and_duplicate_refund_guards(self):
        service=self.owner_sandbox()
        before=self.txn(environment='Sandbox')
        self.assertEqual(service.apply(before,revoke=True),'revoked')
        self.assertEqual(service.apply(before,expected_member=self.member),'revoked')
        self.assertEqual(self.paid(),0)
        after=self.txn(environment='Sandbox',transactionId='10000000002')
        self.assertEqual(service.apply(after,expected_member=self.member),'credited')
        self.assertEqual(self.paid(),30)
        for _ in range(2):
            self.assertEqual(service.apply(after,revoke=True),'revoked')
        self.assertEqual(service.apply(after,expected_member=self.member),'revoked')
        self.assertEqual(self.paid(),0)

if __name__=='__main__':unittest.main()
