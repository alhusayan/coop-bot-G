"""Credentialed demonstration accounts for App Review, using normal sessions.

No credential is shipped in the app and there is no review-only entitlement or
behaviour switch. Explicit server configuration provisions isolated members once.
Deletion erases their credentials and keeps only an opaque provisioning tombstone
so a restart cannot recreate the account or refill its initial credit allocation.
"""
import asyncio
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from collections import deque

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

from findzia_accounts import digest, display_name


HASH_ITERATIONS = 600_000
SESSION_SECONDS = 43_200
MAX_ACCOUNTS = 10
MAX_CREDITS = 500
MAX_PASSWORD_CHARS = 256
USERNAME = re.compile(r'[a-z0-9][a-z0-9_.@+-]{2,79}')
MEMBER_ID = re.compile(r'[A-Za-z0-9_-]{12,128}')


def _b64(value):
    return base64.urlsafe_b64encode(value).decode('ascii').rstrip('=')


def _unb64(value, length):
    if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', value):
        raise ValueError('invalid_password_hash')
    result = base64.b64decode(value + '=' * (-len(value) % 4), altchars=b'-_', validate=True)
    if len(result) != length or _b64(result) != value:
        raise ValueError('invalid_password_hash')
    return result


def _parse_hash(encoded):
    if not isinstance(encoded, str) or len(encoded) > 200:
        raise ValueError('invalid_password_hash')
    parts = encoded.split('$')
    # One fixed, bounded cost gives nonexistent users the same verification work.
    if len(parts) != 4 or parts[:2] != ['pbkdf2_sha256', str(HASH_ITERATIONS)]:
        raise ValueError('invalid_password_hash')
    return _unb64(parts[2], 16), _unb64(parts[3], 32)


def make_password_hash(password):
    """Offline provisioning helper. Return only the salted hash, never log it."""
    if not isinstance(password, str) or not 16 <= len(password) <= MAX_PASSWORD_CHARS:
        raise ValueError('password_must_have_16_to_256_characters')
    salt = secrets.token_bytes(16)
    key = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, HASH_ITERATIONS)
    return f'pbkdf2_sha256${HASH_ITERATIONS}${_b64(salt)}${_b64(key)}'


def verify_password(password, encoded):
    salt, expected = _parse_hash(encoded)
    actual = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, HASH_ITERATIONS)
    return hmac.compare_digest(actual, expected)


def _username(value):
    if not isinstance(value, str) or len(value) > 80:
        return ''
    value = value.strip().lower()
    return value if USERNAME.fullmatch(value) else ''


def _slot(member_id):
    return digest('findzia-review-provisioning:' + member_id)


def _username_key(username):
    return digest('findzia-review-username:' + username)


def _configuration(raw):
    if not isinstance(raw, str) or len(raw.encode('utf-8')) > 16_384:
        raise ValueError('invalid_review_configuration')
    rows = json.loads(raw or '[]')
    if not isinstance(rows, list) or len(rows) > MAX_ACCOUNTS:
        raise ValueError('invalid_review_configuration')
    result, members, names = [], set(), set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError('invalid_review_configuration')
        member = row.get('member_id')
        username = _username(row.get('username'))
        password_hash = row.get('password_hash')
        credits = row.get('credits', 80)
        if (not isinstance(member, str) or not MEMBER_ID.fullmatch(member)
                or not username or member in members or username in names
                or type(credits) is not int or not 0 <= credits <= MAX_CREDITS):
            raise ValueError('invalid_review_configuration')
        _parse_hash(password_hash)
        name = display_name(row.get('name', 'Findzia review account'), strict=True)
        result.append(dict(slot=_slot(member), member_id=member,
                           username_hash=_username_key(username), password_hash=password_hash,
                           name=name, credits=credits))
        members.add(member)
        names.add(username)
    return result


class ReviewAccess:
    def __init__(self, accounts, credits, config=None):
        self.accounts, self.credits = accounts, credits
        self.available = False
        self.configuration_error = None
        self._configured_slots = set()
        self._lock = threading.Lock()
        self._attempts = {}
        self._verify_slots = threading.BoundedSemaphore(2)
        self._clock = time.monotonic
        self._dummy_hash = (f'pbkdf2_sha256${HASH_ITERATIONS}$'
                            f'{_b64(secrets.token_bytes(16))}${_b64(secrets.token_bytes(32))}')
        env = os.environ if config is None else config
        try:
            records = _configuration(env.get('FINDZIA_REVIEW_ACCOUNTS', '[]'))
        except (ValueError, TypeError, UnicodeError, HTTPException):
            self.configuration_error = 'invalid_review_configuration'
            return
        if not accounts.available or not credits.available:
            return
        try:
            self._initialize(records)
        except (sqlite3.Error, ValueError):
            # Do not expose username, password material, configuration or SQL.
            self.configuration_error = 'review_provisioning_failed'
            return
        self._configured_slots = {r['slot'] for r in records}
        self.available = bool(records)

    def _initialize(self, records):
        with self.accounts.connect() as db:
            db.execute('''CREATE TABLE IF NOT EXISTS fz_review_credentials(
                slot TEXT PRIMARY KEY, username_hash TEXT UNIQUE, password_hash TEXT,
                member TEXT UNIQUE REFERENCES fz_members(id) ON DELETE SET NULL,
                active INTEGER NOT NULL CHECK(active IN (0,1)),
                created INTEGER NOT NULL, disabled INTEGER)''')
            db.execute('BEGIN IMMEDIATE')
            now = int(time.time())
            for row in records:
                prior = db.execute('SELECT * FROM fz_review_credentials WHERE slot=?',
                                   (row['slot'],)).fetchone()
                if prior:
                    member = (db.execute('SELECT provider,subject FROM fz_members WHERE id=?',
                                         (prior['member'],)).fetchone() if prior['member'] else None)
                    if (not prior['active'] or not member or prior['member'] != row['member_id']
                            or member['provider'] != 'demo' or member['subject'] != row['slot']):
                        # Never resurrect a deleted/missing account, even with the
                        # original environment configuration still installed.
                        self._disable_slot(db, row['slot'], now)
                        continue
                    if (prior['username_hash'] != row['username_hash']
                            or prior['password_hash'] != row['password_hash']):
                        db.execute('DELETE FROM fz_sessions WHERE member=?', (prior['member'],))
                        db.execute('DELETE FROM fz_exchange WHERE member=?', (prior['member'],))
                        db.execute('UPDATE fz_review_credentials SET username_hash=?,password_hash=? WHERE slot=?',
                                   (row['username_hash'], row['password_hash'], row['slot']))
                    continue  # Changing config or restarting never refills credits.
                if db.execute('SELECT 1 FROM fz_members WHERE id=? OR (provider=? AND subject=?)',
                              (row['member_id'], 'demo', row['slot'])).fetchone():
                    raise ValueError('review_identity_collision')
                db.execute('''INSERT INTO fz_members(id,provider,subject,email,name,created)
                              VALUES(?,?,?,?,?,?)''',
                           (row['member_id'], 'demo', row['slot'], '', row['name'], now))
                db.execute('''INSERT INTO fz_review_credentials
                              (slot,username_hash,password_hash,member,active,created,disabled)
                              VALUES(?,?,?,?,1,?,NULL)''',
                           (row['slot'], row['username_hash'], row['password_hash'], row['member_id'], now))
                if row['credits']:
                    grant = 'review:' + row['slot']
                    # Spaces' migration doubles old search grants unless their
                    # plan starts with space_. These units are already flexible.
                    plan = 'space_app_review' if self.credits.spaces_pricing else 'app_review'
                    db.execute('''INSERT INTO fz_credit_grants
                                  (id,member,kind,plan,quantity,remaining,starts,expires,revoked)
                                  VALUES(?,?,'pack',?,?,?,?,NULL,0)''',
                               (grant, row['member_id'], plan, row['credits'], row['credits'], now))
                    self.credits.ledger(db, row['member_id'], grant, None, row['credits'],
                                        'app_review_allocation', now)

    @staticmethod
    def _disable_slot(db, slot, now):
        member = db.execute('SELECT member FROM fz_review_credentials WHERE slot=?', (slot,)).fetchone()
        if member and member['member']:
            db.execute('DELETE FROM fz_sessions WHERE member=?', (member['member'],))
            db.execute('DELETE FROM fz_exchange WHERE member=?', (member['member'],))
        db.execute('''UPDATE fz_review_credentials SET username_hash=NULL,password_hash=NULL,
                      member=NULL,active=0,disabled=COALESCE(disabled,?) WHERE slot=?''', (now, slot))

    @staticmethod
    def disable_for_member(db, member_id):
        """Erase login material in the caller's account-deletion transaction.

        Call before deleting fz_members. The remaining slot is only a digest of
        the random provisioning ID, with no username, password, or member link.
        """
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fz_review_credentials'").fetchone():
            return 0
        rows = db.execute('SELECT slot FROM fz_review_credentials WHERE member=?', (member_id,)).fetchall()
        for row in rows:
            ReviewAccess._disable_slot(db, row['slot'], int(time.time()))
        return len(rows)

    def _admit(self, peer, username):
        now = self._clock()
        keys = [(('peer', digest(str(peer)[:256])), 60, 20),
                (('username', _username_key(username)), 300, 6)]
        with self._lock:
            self._attempts = {key: times for key, times in self._attempts.items()
                              if times and now - times[-1] < 300}
            if len(self._attempts) >= 4096 and any(k not in self._attempts for k, _, _ in keys):
                raise HTTPException(429, 'try_later')
            for key, window, limit in keys:
                times = self._attempts.setdefault(key, deque())
                while times and now - times[0] >= window:
                    times.popleft()
                if len(times) >= limit:
                    raise HTTPException(429, 'try_later')
            for key, _, _ in keys:
                self._attempts[key].append(now)

    def sign_in(self, payload, peer='unknown'):
        if not self.available:
            raise HTTPException(503, 'demo_sign_in_unavailable')
        username = _username(payload.get('username')) if isinstance(payload, dict) else ''
        password = payload.get('password') if isinstance(payload, dict) else None
        valid_input = isinstance(password, str) and 1 <= len(password) <= MAX_PASSWORD_CHARS
        check_password = password if valid_input else 'invalid-password-input'
        self._admit(peer, username)
        if not self._verify_slots.acquire(blocking=False):
            raise HTTPException(429, 'try_later')
        try:
            with self.accounts.connect() as db:
                row = db.execute('''SELECT c.* FROM fz_review_credentials c
                                    JOIN fz_members m ON m.id=c.member
                                    WHERE c.username_hash=? AND c.active=1
                                      AND m.provider='demo' AND m.subject=c.slot''',
                                 (_username_key(username),)).fetchone() if username else None
            if row and row['slot'] not in self._configured_slots:
                row = None
            encoded = row['password_hash'] if row else self._dummy_hash
            try:
                matched = verify_password(check_password, encoded)
            except (ValueError, TypeError, UnicodeError):
                verify_password('invalid-password-input', self._dummy_hash)
                matched = False
            if not (valid_input and matched and row):
                raise HTTPException(401, 'invalid_demo_credentials')
            token, now = secrets.token_urlsafe(48), int(time.time())
            expires = now + SESSION_SECONDS
            with self.accounts.connect() as db:
                db.execute('BEGIN IMMEDIATE')
                current = db.execute('''SELECT c.* FROM fz_review_credentials c
                                        JOIN fz_members m ON m.id=c.member
                                        WHERE c.slot=? AND c.active=1 AND m.provider='demo'
                                          AND m.subject=c.slot''', (row['slot'],)).fetchone()
                if (not current or current['member'] != row['member']
                        or current['username_hash'] != row['username_hash']
                        or current['password_hash'] != row['password_hash']):
                    raise HTTPException(401, 'invalid_demo_credentials')
                try:
                    self.accounts.require_active(db, row['member'])
                except HTTPException:
                    raise HTTPException(401, 'invalid_demo_credentials') from None
                self.accounts.clean_expired(db)
                db.execute('INSERT INTO fz_sessions VALUES(?,?,?)', (digest(token), row['member'], expires))
            return dict(ok=True, access_token=token, expires_at=expires, member=self.accounts.member(token))
        finally:
            self._verify_slots.release()


def install_review_access(app, accounts, credits, config=None):
    service = ReviewAccess(accounts, credits, config)
    app.state.findzia_review_access = service

    @app.post('/api/account/auth/demo')
    async def demo_sign_in(request: Request):
        accounts.allow_request(request)
        payload = await accounts.body(request)
        peer = request.client.host if request.client else 'unknown'
        value = await asyncio.to_thread(service.sign_in, payload, peer)
        return JSONResponse(value, headers={'Cache-Control': 'no-store'})

    return service
