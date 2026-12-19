"""Authenticated, resumable erasure of Findzia accounts and guest data.

Confirmation is bound to a bearer and server-resolved owners. Remote erasure
finishes before the account/credit rows are removed. A small 30-day receipt
lets an iPhone safely recover a response lost after the deletion committed.
"""
import asyncio
from contextlib import closing
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time

import requests
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse
from cryptography.fernet import InvalidToken

from findzia_account_tokens import open_apple_token

SPACES_URL = 'https://findzia-spaces-production.up.railway.app/internal/account/erase'
SPACES_OPERATION = '/internal/account/erase'


def hashed(value):
    return hashlib.sha256(value.encode()).hexdigest()


def tables(db):
    return {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}


class AccountDeletion:
    def __init__(self, app, credits, listings=None, config=None, transport=None):
        self.app, self.credits, self.accounts = app, credits, credits.accounts
        self.listings = listings
        env = os.environ if config is None else config
        self.key = env.get('FINDZIA_SPACES_ENGINE_KEY', '')
        self.transport = transport or requests.post
        self.available = bool(self.accounts.available and credits.available
                              and self.accounts.data_cipher and len(self.key) >= 32)
        if self.accounts.available:
            with self.accounts.connect() as db:
                db.executescript('''
                CREATE TABLE IF NOT EXISTS fz_account_deletions(
                  id TEXT PRIMARY KEY,bearer_hash TEXT NOT NULL,confirmation_hash TEXT NOT NULL,
                  member TEXT NOT NULL,provider TEXT NOT NULL,members TEXT NOT NULL,
                  local_guest TEXT NOT NULL DEFAULT '',
                  state TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,
                  lease INTEGER NOT NULL DEFAULT 0,next_try INTEGER NOT NULL DEFAULT 0,
                  payload TEXT NOT NULL DEFAULT '',result TEXT NOT NULL DEFAULT '',
                  rooms_done INTEGER NOT NULL DEFAULT 0,room_ids TEXT NOT NULL DEFAULT '[]',
                  apple_revoked INTEGER NOT NULL DEFAULT 0);
                CREATE INDEX IF NOT EXISTS fz_deletions_bearer ON fz_account_deletions(bearer_hash,created);
                CREATE INDEX IF NOT EXISTS fz_deletions_pending ON fz_account_deletions(state,next_try);
                ''')

    def check(self):
        if not self.available:
            raise HTTPException(503, 'account_deletion_unavailable')

    def _receipt(self, row):
        value = json.loads(row['result'])
        if not isinstance(value, dict) or not value.get('deleted'):
            raise HTTPException(503, 'account_deletion_pending')
        return value

    def prepare(self, token, body):
        self.check()
        now, bearer = int(time.time()), hashed(token)
        confirmation = secrets.token_urlsafe(32)
        with self.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            db.execute("DELETE FROM fz_account_deletions WHERE state IN ('prepared','done') AND expires<?", (now,))
            old = db.execute("SELECT * FROM fz_account_deletions WHERE bearer_hash=? AND state IN ('pending','done') "
                             "ORDER BY created DESC LIMIT 1", (bearer,)).fetchone()
            if old:
                if old['state'] == 'done':
                    return self._receipt(old)
                db.execute('UPDATE fz_account_deletions SET confirmation_hash=?,expires=? WHERE id=?',
                           (hashed(confirmation), now+900, old['id']))
                return dict(ok=True, member_id=old['member'], provider=old['provider'],
                            requires_reauthentication=False, confirmation_token=confirmation,
                            expires_at=now+900, pending=True)
        # A logged-in member is never selected by client-supplied email or ID.
        actor = self.credits.guest_member(token) if token.startswith('fz_guest_') else self.accounts.member(token)
        member = actor['id']
        with self.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            self.accounts.require_active(db, member)
            principal = db.execute('SELECT provider FROM fz_members WHERE id=?', (member,)).fetchone()
            provider = principal['provider']
            owned = {member}
            local_guest = member if provider == 'guest' else ''
            if provider != 'guest':
                owned.update(r['member'] for r in db.execute('SELECT member FROM fz_guests WHERE linked_member=?', (member,)))
                guest_token = body.get('guest_token')
                if isinstance(guest_token, str) and re.fullmatch(r'fz_guest_[a-f0-9]{64}', guest_token):
                    guest = db.execute('SELECT member,linked_member FROM fz_guests WHERE token_hash=?', (hashed(guest_token),)).fetchone()
                    if guest and guest['linked_member'] in (None, member):
                        owned.add(guest['member'])
                        local_guest = guest['member']
            operation = secrets.token_hex(16)
            if len(owned) > 256:
                raise HTTPException(503, 'account_deletion_unavailable')
            db.execute("DELETE FROM fz_account_deletions WHERE bearer_hash=? AND state='prepared'", (bearer,))
            db.execute("INSERT INTO fz_account_deletions(id,bearer_hash,confirmation_hash,member,provider,members,local_guest,state,created,expires) "
                       "VALUES(?,?,?,?,?,?,?,'prepared',?,?)",
                       (operation, bearer, hashed(confirmation), member, provider, json.dumps(sorted(owned)), local_guest, now, now+900))
        return dict(ok=True, member_id=member, provider=provider, requires_reauthentication=False,
                    confirmation_token=confirmation, expires_at=now+900)

    def delete(self, token, body):
        self.check()
        confirmation = body.get('confirmation_token')
        if body.get('confirm') is not True or not isinstance(confirmation, str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}', confirmation):
            raise HTTPException(400, 'account_deletion_confirmation_required')
        bearer, now = hashed(token), int(time.time())
        with self.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT * FROM fz_account_deletions WHERE bearer_hash=? AND confirmation_hash=?',
                             (bearer, hashed(confirmation))).fetchone()
            if not row or (row['state'] != 'pending' and row['expires'] < now):
                raise HTTPException(409, 'account_deletion_confirmation_expired')
            if row['state'] == 'done':
                return self._receipt(row)
            operation = row['id']
            if row['state'] == 'prepared':
                # Recheck the session inside the same lock as admission fencing.
                if token.startswith('fz_guest_'):
                    live = db.execute('SELECT member FROM fz_guests WHERE token_hash=?', (bearer,)).fetchone()
                else:
                    live = db.execute('SELECT member FROM fz_sessions WHERE hash=? AND expires>?', (bearer, now)).fetchone()
                if not live or live['member'] != row['member']:
                    raise HTTPException(401, 'session_expired')
                ids = json.loads(row['members'])
                placeholders = ','.join('?' for _ in ids)
                # A guest may have linked to a different member since prepare.
                for mid in ids:
                    self.accounts.require_active(db, mid)
                    guest = db.execute('SELECT linked_member FROM fz_guests WHERE member=?', (mid,)).fetchone()
                    if mid != row['member'] and guest and guest['linked_member'] not in (None, row['member']):
                        raise HTTPException(409, 'account_deletion_confirmation_expired')
                reservations = [dict(r) for r in db.execute(
                    f'SELECT DISTINCT r.* FROM fz_credit_requests r LEFT JOIN fz_credit_grants g ON g.id=r.grant_id '
                    f'WHERE r.member IN ({placeholders}) OR g.member IN ({placeholders})', ids+ids)]
                if any(r['state'] == 'reserved' for r in reservations):
                    raise HTTPException(409, 'account_busy')
                session = body.get('spaces_session', '')
                if not isinstance(session, str) or len(session) > 512 or any(c in session for c in '\r\n'):
                    raise HTTPException(400, 'invalid_request')
                payload = dict(operation=SPACES_OPERATION, request_id=operation, member_ids=ids,
                               billing_requests=sorted({r['request'] for r in reservations if r['path']=='/internal/spaces/design'}))
                if len(payload['billing_requests']) > 20000:
                    raise HTTPException(503, 'account_deletion_unavailable')
                if session:
                    payload['spaces_session'] = session
                encrypted = self.accounts.data_cipher.encrypt(json.dumps(payload, separators=(',', ':')).encode()).decode()
                for mid in ids:
                    db.execute('INSERT INTO fz_erasing_members VALUES(?,?,?)', (mid, operation, now))
                db.execute("UPDATE fz_account_deletions SET state='pending',payload=?,next_try=? WHERE id=?",
                           (encrypted, now, operation))
        return self.process(operation)

    def _cancel_subscriptions(self, ids):
        with self.accounts.connect() as db:
            existing = tables(db)
            subscriptions = []
            for prefix in ('fz_paddle_', 'fz_paddle_live_'):
                table = prefix+'subscription'
                if table in existing:
                    for member in ids:
                        subscriptions.extend((prefix, dict(r)) for r in db.execute(
                            f"SELECT * FROM {table} WHERE member=? AND status NOT IN ('canceled','cancelled')", (member,)))
        service = getattr(self.app.state, 'findzia_paddle', None)
        for prefix, row in subscriptions:
            if not service or service.prefix != prefix or not service.key:
                raise HTTPException(503, 'account_deletion_subscription_pending')
            sid = row['id']
            if not re.fullmatch(r'sub_[a-z0-9]{26}', sid):
                raise HTTPException(503, 'account_deletion_subscription_pending')
            remote = service.api('GET', '/subscriptions/'+sid)
            if remote.get('id') != sid or remote.get('customer_id') != row['customer']:
                raise HTTPException(503, 'account_deletion_subscription_pending')
            if remote.get('status') != 'canceled':
                remote = service.api('POST', '/subscriptions/'+sid+'/cancel', {'effective_from':'immediately'})
            if (remote.get('id') != sid or remote.get('customer_id') != row['customer']
                    or remote.get('status') != 'canceled'):
                raise HTTPException(503, 'account_deletion_subscription_pending')
            with self.accounts.connect() as db:
                db.execute(f"UPDATE {prefix}subscription SET status='canceled' WHERE id=? AND member=?",
                           (sid, row['member']))

    def _revoke_apple(self, row):
        if row['provider'] != 'apple' or row['apple_revoked']:
            return False
        with self.accounts.connect() as db:
            credential = open_apple_token(db, row['member'], self.accounts.data_cipher)
        if not credential:
            # Older deployments did not retain revocation tokens. Apple requires
            # fulfilling deletion anyway; the client explains manual unlinking.
            return True
        response = self.transport('https://appleid.apple.com/auth/revoke',
                                  data={'client_id':self.accounts.ids['apple'],
                                        'client_secret':self.accounts.apple_secret(),
                                        'token':credential['token'], 'token_type_hint':credential['hint']},
                                  timeout=(3, 10), allow_redirects=False)
        if response.status_code != 200:
            raise HTTPException(503, 'account_deletion_pending')
        with self.accounts.connect() as db:
            db.execute('UPDATE fz_account_deletions SET apple_revoked=1 WHERE id=?', (row['id'],))
        return False

    def _erase_spaces(self, payload):
        raw = json.dumps(payload, separators=(',', ':'), sort_keys=True).encode()
        stamp, nonce = str(int(time.time())), secrets.token_hex(16)
        signed = stamp.encode()+b'\n'+nonce.encode()+b'\n'+raw
        response = self.transport(SPACES_URL, data=raw,
                                  headers={'Content-Type':'application/json',
                                           'X-Findzia-Spaces-Time':stamp,
                                           'X-Findzia-Spaces-Nonce':nonce,
                                           'X-Findzia-Spaces-Signature':hmac.new(self.key.encode(), signed, hashlib.sha256).hexdigest()},
                                  timeout=(3, 20), allow_redirects=False)
        if response.status_code == 409:
            try: code = response.json().get('error')
            except (ValueError, AttributeError): code = None
            if code == 'ROOM_ERASURE_BUSY':
                raise HTTPException(409, 'account_busy')
        if response.status_code == 401:
            try: code = response.json().get('error')
            except (ValueError, AttributeError): code = None
            if code == 'INVALID_SPACES_SESSION':
                raise HTTPException(401, 'invalid_spaces_session')
        if response.status_code != 200:
            raise HTTPException(503, 'account_deletion_pending')
        value = response.json()
        room_ids = value.get('deleted_room_ids') if isinstance(value, dict) else None
        if (not value.get('ok') or not isinstance(room_ids, list)
                or any(not isinstance(x, str) or not re.fullmatch(r'[a-f0-9]{24}', x) for x in room_ids)):
            raise HTTPException(503, 'account_deletion_pending')
        return sorted(set(room_ids))

    def _erase_listings(self, ids):
        if self.listings is None:
            return
        with closing(self.listings.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            existing = tables(db)
            for member in ids:
                db.execute('INSERT OR IGNORE INTO listing_erased_owners VALUES(?,?)', (hashed(member), int(time.time())))
                db.execute('DELETE FROM terms WHERE listing IN (SELECT id FROM listings WHERE owner=?)', (member,))
                if 'listing_chats' in existing:
                    db.execute('DELETE FROM listing_chats WHERE buyer=? OR seller=?',(member,member))
                if 'chat_blocks' in existing:
                    db.execute('DELETE FROM chat_blocks WHERE member=? OR blocked=?',(member,member))
                db.execute('DELETE FROM listings WHERE owner=?', (member,))
                for table in ('listing_phone_checks','listing_verified_phones','listing_sms_consent','listing_draft_usage'):
                    if table in existing:
                        db.execute(f'DELETE FROM {table} WHERE owner=?', (member,))

    def _erase_journal(self, ids):
        journal = self.credits.runtime.journal
        if journal.directory is None or not journal.directory.exists():
            return
        for path in journal.directory.glob('*.json'):
            try:
                value = json.loads(path.read_text())
                if (value.get('member') in ids and isinstance(value.get('request'), str)
                        and path == journal.path(value['member'], value['request'])):
                    path.unlink(missing_ok=True)
            except FileNotFoundError:
                continue

    def process(self, operation):
        now = int(time.time())
        with self.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT * FROM fz_account_deletions WHERE id=?', (operation,)).fetchone()
            if not row:
                raise HTTPException(404, 'not_found')
            if row['state'] == 'done':
                return self._receipt(row)
            if row['state'] != 'pending' or row['lease'] > now:
                raise HTTPException(409, 'account_deletion_pending')
            db.execute('UPDATE fz_account_deletions SET lease=? WHERE id=?', (now+180, operation))
            row = dict(row)
        try:
            payload = json.loads(self.accounts.data_cipher.decrypt(row['payload'].encode()))
            ids = json.loads(row['members'])
            from findzia_erasure_payments import prepare_payment_erasure
            prepare_payment_erasure(self.app, ids)
            self._cancel_subscriptions(ids)
            if row['rooms_done']:
                room_ids = json.loads(row['room_ids'])
            else:
                # Busy is checked remotely before destructive work starts there.
                try:
                    room_ids = self._erase_spaces(payload)
                except HTTPException as error:
                    if error.detail != 'invalid_spaces_session' or not payload.get('member_ids') or not payload.get('spaces_session'):
                        raise
                    # Spaces rejects an invalid optional cookie before any mutation.
                    # Verified member/request proofs still authorize the account's
                    # rooms. Persist the corrected payload for the exact retry.
                    payload.pop('spaces_session')
                    encrypted = self.accounts.data_cipher.encrypt(json.dumps(payload, separators=(',', ':')).encode()).decode()
                    with self.accounts.connect() as db:
                        db.execute('UPDATE fz_account_deletions SET payload=? WHERE id=?', (encrypted, operation))
                    room_ids = self._erase_spaces(payload)
                # Keep cleanup IDs if a later provider step takes longer than
                # Spaces' own idempotency receipt. Never lose the local cleanup
                # proof merely because Apple revocation is temporarily offline.
                with self.accounts.connect() as db:
                    db.execute('UPDATE fz_account_deletions SET rooms_done=1,room_ids=? WHERE id=?',
                               (json.dumps(room_ids), operation))
                row['rooms_done'] = 1
            apple_manual = self._revoke_apple(row)
            self._erase_listings(ids)
            self._erase_journal(ids)
            receipt = dict(ok=True, deleted=True, member_id=row['member'], deleted_member_ids=ids,
                           deleted_room_ids=room_ids, guest_deleted=bool(row['local_guest'] and row['local_guest'] in ids),
                           apple_revocation_required=apple_manual)
            from findzia_erasure_store import erase_members
            with self.accounts.connect() as db:
                db.execute('BEGIN IMMEDIATE')
                erase_members(db, ids, int(time.time()))
                db.execute('DELETE FROM fz_erasing_members WHERE operation=?', (operation,))
                placeholders = ','.join('?' for _ in ids)
                db.execute(f'DELETE FROM fz_account_deletions WHERE member IN ({placeholders}) AND id!=?', ids+[operation])
                # No profile, provider token, room cookie or billing request set
                # remains in the receipt. Random local cleanup IDs expire in 30 days.
                db.execute("UPDATE fz_account_deletions SET state='done',member='',members='[]',local_guest='',payload='',room_ids='[]',"
                           "result=?,expires=?,lease=0 WHERE id=?",
                           (json.dumps(receipt), int(time.time())+30*86400, operation))
            return receipt
        except HTTPException as error:
            with self.accounts.connect() as db:
                db.execute('BEGIN IMMEDIATE')
                if error.detail == 'account_busy' and not row['rooms_done']:
                    db.execute('DELETE FROM fz_erasing_members WHERE operation=?', (operation,))
                    db.execute("UPDATE fz_account_deletions SET state='prepared',payload='',lease=0,expires=? WHERE id=?",
                               (int(time.time())+900, operation))
                else:
                    db.execute('UPDATE fz_account_deletions SET lease=0,next_try=? WHERE id=?',
                               (int(time.time())+60, operation))
            raise
        except Exception:
            with self.accounts.connect() as db:
                db.execute('UPDATE fz_account_deletions SET lease=0,next_try=? WHERE id=?',
                           (int(time.time())+60, operation))
            # Never log provider credentials, IDs or the decrypted payload.
            raise HTTPException(503, 'account_deletion_pending') from None

    def pending(self):
        with self.accounts.connect() as db:
            now = int(time.time())
            db.execute("DELETE FROM fz_account_deletions WHERE state IN ('prepared','done') AND expires<?", (now,))
            return [r['id'] for r in db.execute("SELECT id FROM fz_account_deletions WHERE state='pending' AND lease<=? "
                                               "AND next_try<=? LIMIT 8", (now, now))]

    def delete_legacy_guest(self, body):
        self.check()
        operation, session = body.get('request_id'), body.get('spaces_session')
        if (body.get('confirm') is not True or not isinstance(operation, str)
                or not re.fullmatch(r'[a-f0-9]{32}', operation)
                or not isinstance(session, str) or not 1 <= len(session) <= 512
                or any(c in session for c in '\r\n')):
            raise HTTPException(400, 'account_deletion_confirmation_required')
        # Possession of the signed room cookie authorizes only its anonymous,
        # demonstrably unbilled legacy rooms. It never selects a member account.
        rooms = self._erase_spaces(dict(operation=SPACES_OPERATION, request_id=operation,
                                      member_ids=[], billing_requests=[], spaces_session=session))
        return dict(ok=True, deleted=True, member_id='local-guest', deleted_member_ids=[],
                    deleted_room_ids=rooms, guest_deleted=True, apple_revocation_required=False)


def install_account_deletion(app, credits, listings=None):
    service = AccountDeletion(app, credits, listings)
    app.state.findzia_account_deletion = service
    worker = None
    def result(value):
        return JSONResponse(value, headers={'Cache-Control':'no-store'})
    @app.post('/api/account/deletion/prepare')
    async def prepare(request: Request):
        service.accounts.allow_request(request)
        body = await service.accounts.body(request)
        return result(await asyncio.to_thread(service.prepare, service.accounts.token(request), body))
    @app.post('/api/account/delete')
    async def delete(request: Request):
        service.accounts.allow_request(request)
        body = await service.accounts.body(request)
        return result(await asyncio.to_thread(service.delete, service.accounts.token(request), body))
    @app.post('/api/account/guest-data/delete')
    async def delete_legacy_guest(request: Request):
        service.accounts.allow_request(request)
        body = await service.accounts.body(request)
        return result(await asyncio.to_thread(service.delete_legacy_guest, body))
    async def maintain():
        while True:
            try:
                for operation in await asyncio.to_thread(service.pending):
                    try: await asyncio.to_thread(service.process, operation)
                    except HTTPException: pass
            except (sqlite3.Error, OSError):
                pass
            await asyncio.sleep(30)
    @app.on_event('startup')
    async def start():
        nonlocal worker
        if service.available:
            worker = asyncio.create_task(maintain())
    @app.on_event('shutdown')
    async def stop():
        if worker:
            worker.cancel()
            await asyncio.gather(worker, return_exceptions=True)
    return service
