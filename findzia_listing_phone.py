"""One-time codes for the phone number displayed on an advertiser's listings."""
import hashlib
import hmac
import logging
import os
import re
import secrets
import time
from contextlib import closing

from findzia_firebase_phone import FirebasePhone

import phonenumbers
import requests
from fastapi import HTTPException

CODE_LIFETIME = 300
VERIFIED_LIFETIME = 30 * 86400
RESEND_DELAY = 60
DAILY_CODE_LIMIT = 8
OWNER_LOGIN_DAILY_CODE_LIMIT = 30
SMS_CONSENT = 'listing-sms-v1'
LOGIN_CONSENT = 'listing-vonage-login-v1'
VERIFY_BASE = 'https://verify.twilio.com/v2/Services'
SID = r'[0-9a-fA-F]{32}'


def contact_number(value, country, *, markets=None):
    try:
        if not isinstance(value, str) or not re.fullmatch(r'[+\d() .-]{5,32}', value):
            raise ValueError()
        number = phonenumbers.parse(value, country.upper())
        if not phonenumbers.is_valid_number(number):
            raise ValueError()
        if markets is not None and (phonenumbers.region_code_for_number(number) or '').lower() not in markets:
            raise HTTPException(422, 'otp_country')
        return phonenumbers.format_number(number, phonenumbers.PhoneNumberFormat.E164)
    except (ValueError, phonenumbers.NumberParseException):
        raise HTTPException(422, 'phone') from None


def initialize(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS listing_migrations(name TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS listing_phone_checks(
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, phone TEXT NOT NULL, created INTEGER NOT NULL,
            digest TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0);
        CREATE INDEX IF NOT EXISTS phone_check_owner ON listing_phone_checks(owner,created);
        CREATE INDEX IF NOT EXISTS phone_check_phone ON listing_phone_checks(phone,created);
        CREATE INDEX IF NOT EXISTS phone_check_age ON listing_phone_checks(created);
        CREATE TABLE IF NOT EXISTS listing_verified_phones(
            owner TEXT NOT NULL, phone TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(owner,phone));
        CREATE TABLE IF NOT EXISTS listing_sms_consent(
            request_id TEXT PRIMARY KEY, owner TEXT NOT NULL, phone TEXT NOT NULL, agreed_at INTEGER NOT NULL,
            notice TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS listing_sms_consent_date ON listing_sms_consent(agreed_at);
        CREATE TABLE IF NOT EXISTS listing_draft_usage(owner TEXT NOT NULL, created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS listing_draft_owner ON listing_draft_usage(owner,created);
        CREATE INDEX IF NOT EXISTS listing_draft_date ON listing_draft_usage(created);
        CREATE TABLE IF NOT EXISTS listing_erased_owners(owner_hash TEXT PRIMARY KEY,created INTEGER NOT NULL);
    """)
    db.execute('BEGIN IMMEDIATE')
    columns = {row[1] for row in db.execute('PRAGMA table_info(listing_phone_checks)')}
    if 'provider_sid' not in columns:
        db.execute("ALTER TABLE listing_phone_checks ADD COLUMN provider_sid TEXT NOT NULL DEFAULT ''")
    if 'state' not in columns:
        db.execute("ALTER TABLE listing_phone_checks ADD COLUMN state TEXT NOT NULL DEFAULT 'legacy'")
    if 'login_peer' not in columns:
        db.execute("ALTER TABLE listing_phone_checks ADD COLUMN login_peer TEXT NOT NULL DEFAULT ''")
    db.execute("CREATE INDEX IF NOT EXISTS listing_provider_sid ON listing_phone_checks(provider_sid) WHERE provider_sid!=''")
    if db.execute("INSERT OR IGNORE INTO listing_migrations VALUES('require_verified_contact')").rowcount:
        # Existing published listings retain their URL. Pending ones need proof before publication.
        db.execute("""UPDATE listings SET state='changes',reason='verify_phone',lease='',fingerprint='legacy:'||id
                      WHERE state='queued'""")
    db.commit()


def verified(db, owner, phone, now):
    return bool(db.execute('SELECT 1 FROM listing_verified_phones WHERE owner=? AND phone=? AND expires>?',
                           (owner, phone, now)).fetchone())


class TwilioVerify:
    """Start and check managed SMS codes in the same Twilio Verify service."""
    def __init__(self):
        self.service = os.getenv('TWILIO_VERIFY_SERVICE_SID', '').strip()
        self.account = os.getenv('TWILIO_ACCOUNT_SID', '').strip()
        key, secret = os.getenv('TWILIO_API_KEY_SID', ''), os.getenv('TWILIO_API_KEY_SECRET', '')
        self.auth = (key, secret) if key or secret else (self.account, os.getenv('TWILIO_AUTH_TOKEN', ''))
        self.state = 'unconfigured'

    @property
    def ready(self):
        return self.state == 'ready'

    def call(self, method, path='', data=None):
        try:
            response = requests.request(method, f'{VERIFY_BASE}/{self.service}{path}', auth=self.auth,
                                        data=data, timeout=(3, 8), allow_redirects=False)
            body = response.json()
            if not isinstance(body, dict):
                raise ValueError()
        except (requests.RequestException, ValueError):
            raise HTTPException(503, 'otp_unavailable') from None
        if 200 <= response.status_code < 300:
            return body
        code = body.get('code')
        logging.getLogger(__name__).warning('Verify %s %s rejected: HTTP %s, error %s', method, path or '/service', response.status_code, code if isinstance(code, int) else 'unknown')
        if code in (21608, 60238, 60410):
            raise HTTPException(503, 'otp_provider_restricted')
        if path == '/Verifications' and data and 'Locale' in data and (response.status_code == 404 or code == 60201):
            raise HTTPException(422, 'otp_translation')
        if method == 'POST' and path == '/VerificationCheck' and (response.status_code == 404 or code == 60202):
            raise HTTPException(422, 'otp_expired')
        if response.status_code == 429 or code in (60203, 60212):
            raise HTTPException(429, 'otp_limit')
        if code in (60605, 60220, 21408):
            raise HTTPException(503, 'otp_route')
        if code in (60205, 21211, 21614):
            raise HTTPException(422, 'otp_mobile')
        raise HTTPException(503, 'otp_unavailable')

    def refresh(self):
        key, secret = self.auth
        if not (re.fullmatch('VA'+SID, self.service) and re.fullmatch('(?:AC|SK)'+SID, key) and secret):
            self.state = 'unconfigured'
            return
        try:
            data = self.call('GET')
        except HTTPException:
            self.state = 'service_unavailable'
            return
        if data.get('sid') != self.service or (self.account and data.get('account_sid') != self.account):
            self.state = 'service_mismatch'
        elif data.get('code_length') != 6:
            self.state = 'six_digit_service_required'
        else:
            self.state = 'ready'

    def start(self, phone, language):
        data = {'To':phone,'Channel':'sms'}
        # Use a supported, explicitly chosen language; otherwise let Verify localize by destination.
        if language in ('ar','en','de','fr','it','es','pt','tr','ru','ja','zh','ko','hi','ur','id','ms'):
            data['Locale'] = 'zh-CN' if language == 'zh' else language
        try:
            result = self.call('POST', '/Verifications', data)
        except HTTPException as exc:
            if exc.detail != 'otp_translation':
                raise
            # The provider rejected the locale before creating a verification.
            del data['Locale']
            result = self.call('POST', '/Verifications', data)
        sid = result.get('sid')
        if (not isinstance(sid, str) or not re.fullmatch('VE'+SID, sid)
                or result.get('status') != 'pending' or result.get('service_sid') != self.service
                or result.get('to') != phone or result.get('channel') != 'sms'):
            raise HTTPException(503, 'otp_unavailable')
        return sid

    def check(self, sid, phone, code):
        result = self.call('POST', '/VerificationCheck', {'VerificationSid':sid, 'Code':code})
        if (result.get('sid') != sid or result.get('service_sid') != self.service
                or result.get('to') != phone or result.get('channel') != 'sms'):
            raise HTTPException(503, 'otp_unavailable')
        if result.get('status') == 'approved' and result.get('valid') is True:
            return True
        if result.get('status') == 'pending':
            return False
        raise HTTPException(422, 'otp_expired')


ROUTED_LOGIN = 'listing-firebase-vonage-login-v2'
ROUTED_SMS = 'listing-firebase-vonage-sms-v2'
# Only explicit failures BEFORE acceptance. Never retry a timeout during send,
# invalid numbers, abuse protections, quotas or rejected verification codes.
FAILOVER = ('sdk-unavailable', 'service-configuration', 'service-disabled')


class PhoneChecks:
    def __init__(self, connect, sender, secret=None, *, firebase=None):
        self.firebase = firebase
        self.connect, self.sender = connect, sender
        # Only used for an unexpired WhatsApp code issued just before the SMS switch.
        self.legacy_secret = secret if secret is not None else (os.getenv('FINDZIA_OTP_SECRET') or os.getenv('WHATSAPP_TOKEN') or '').encode()

    def request(self, owner, phone, language, captcha=None, browser_delivery=False, *, login_peer='', routed=False, ios_delivery=False):
        now, key = int(time.time()), secrets.token_hex(16)
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute('SELECT 1 FROM listing_erased_owners WHERE owner_hash=?',(hashlib.sha256(owner.encode()).hexdigest(),)).fetchone():
                raise HTTPException(401,'session_expired')
            if not login_peer and verified(db, owner, phone, now):
                return {'verified':True}
            primary = bool(routed and self.firebase and self.firebase.ready)
            if not primary and not self.sender.ready:
                raise HTTPException(503, 'otp_unavailable')
            browser_delivery = primary or (browser_delivery and isinstance(self.sender, FirebasePhone))
            if isinstance(self.sender, FirebasePhone) and not browser_delivery and (not isinstance(captcha, str) or not 1 <= len(captcha) <= 32768):
                raise HTTPException(422, 'otp_captcha')
            # Only the normalized login destination can qualify. Never use an
            # editable seller contact or a client-supplied role for this budget.
            daily_limit = DAILY_CODE_LIMIT
            if login_peer and phone and phone == os.getenv('FINDZIA_INSTAGRAM_OWNER_PHONE', '').strip():
                daily_limit = OWNER_LOGIN_DAILY_CODE_LIMIT
            # Both rolling windows must have room. Rejected retries never move the deadline.
            daily_wait = resend_wait = 0
            for column, value in [('owner', owner), ('phone', phone)]:
                recent = db.execute(f"""SELECT created FROM listing_phone_checks
                    WHERE {column}=? AND created>? ORDER BY created DESC LIMIT ?""",
                    (value, now-86400, daily_limit)).fetchall()
                if len(recent) == daily_limit:
                    daily_wait = max(daily_wait, recent[-1][0] + 86400 - now)
                if recent:
                    resend_wait = max(resend_wait, recent[0][0] + RESEND_DELAY - now)
            if daily_wait or resend_wait:
                raise HTTPException(429, 'otp_limit' if daily_wait else 'otp_wait',
                                    headers={'Retry-After':str(max(daily_wait, resend_wait))})
            if db.execute('SELECT count(*) FROM listing_phone_checks WHERE created>?', (now-3600,)).fetchone()[0] >= 100:
                raise HTTPException(429, 'otp_limit')
            if login_peer:
                # Reserve capacity for signed-in sellers and cap anonymous SMS costs.
                daily,hourly,peer_hourly = db.execute("""SELECT count(*),count(CASE WHEN created>? THEN 1 END),
                    count(CASE WHEN created>? AND login_peer=? THEN 1 END) FROM listing_phone_checks
                    WHERE created>? AND login_peer!=''""",(now-3600,now-3600,login_peer,now-86400)).fetchone()
                if daily>=240 or hourly>=60 or peer_hourly>=10:
                    raise HTTPException(429, 'otp_limit')
            # Verify can reuse an outstanding code on resend. Keep it with the requesting account.
            if db.execute("""SELECT 1 FROM listing_phone_checks WHERE phone=? AND owner!=? AND created>?
                             AND state IN ('sending','browser_sending','pending') LIMIT 1""",(phone,owner,now-600)).fetchone():
                raise HTTPException(429, 'otp_limit')
            show_captcha = False
            if browser_delivery:
                previous = db.execute("""SELECT state,sent FROM listing_phone_checks
                    WHERE owner=? AND phone=? AND created>? ORDER BY created DESC LIMIT 1""",
                    (owner,phone,now-86400)).fetchone()
                show_captcha = bool(previous and previous['state'] == 'closed' and not previous['sent'])
            # A rejected Vonage resend should not invalidate the code already in transit.
            db.execute("""UPDATE listing_phone_checks SET state='closed',digest=''
                          WHERE owner=? AND phone=? AND state IN ('legacy','pending','sending','browser_sending')
                          AND NOT (state='pending' AND provider_sid LIKE 'vonage:%')""",(owner,phone))
            state = 'browser_sending' if browser_delivery else 'sending'
            db.execute("INSERT INTO listing_phone_checks(id,owner,phone,created,digest,state,login_peer) VALUES(?,?,?,?,'',?,?)",
                       (key,owner,phone,now,state,login_peer))
            notice = LOGIN_CONSENT if login_peer else getattr(self.sender, 'consent_notice', SMS_CONSENT)
            if routed:
                notice = ROUTED_LOGIN if login_peer else ROUTED_SMS
            db.execute('INSERT INTO listing_sms_consent VALUES(?,?,?,?,?)',(key,owner,phone,now,notice))
            if primary and ios_delivery:
                ticket = secrets.token_hex(32)
                db.execute('UPDATE listing_phone_checks SET digest=? WHERE id=?',
                           ('ios:'+hashlib.sha256(ticket.encode()).hexdigest(),key))
        pending = {'verified':False, 'challenge':key, 'retry_after':RESEND_DELAY, 'expires_in':CODE_LIFETIME}
        if primary and ios_delivery:
            return {**pending, 'provider':'firebase', 'ticket':ticket}
        if primary:
            return {**pending, 'provider':'firebase', 'phone':phone, 'firebase':self.firebase.web_config()}
        if browser_delivery:
            return {**pending, 'phone':phone, 'visible_captcha':show_captcha}
        return self._dispatch(key, owner, phone, language, captcha, pending)

    def _dispatch(self, key, owner, phone, language, captcha, pending):
        try:
            if isinstance(self.sender, FirebasePhone):
                sid = self.sender.start(phone, language, captcha)
            else:
                sid = self.sender.start(phone, language)
        except HTTPException as exc:
            exc.headers = {**(exc.headers or {}), 'Retry-After':str(RESEND_DELAY)}
            with closing(self.connect()) as db, db:
                db.execute("UPDATE listing_phone_checks SET state='closed' WHERE id=?", (key,))
            raise
        with closing(self.connect()) as db, db:
            accepted = db.execute("""UPDATE listing_phone_checks SET sent=1,provider_sid=?,state='pending'
                         WHERE id=? AND state='sending' AND NOT EXISTS(
                         SELECT 1 FROM listing_phone_checks WHERE provider_sid=? AND owner!=?)""",
                                  (sid,key,sid,owner)).rowcount
            if not accepted:
                db.execute("UPDATE listing_phone_checks SET state='closed' WHERE id=?", (key,))
            else:
                db.execute("""UPDATE listing_phone_checks SET state='closed' WHERE owner=? AND phone=?
                              AND state='pending' AND id!=? AND provider_sid LIKE 'vonage:%'""",(owner,phone,key))
        if not accepted:
            raise HTTPException(429, 'otp_limit')
        return pending

    def ios_step(self, data, *, finish=False):
        """Exchange a short-lived iOS capability. No account session travels through Safari."""
        ticket = data.get('ticket')
        if not isinstance(ticket,str) or not re.fullmatch('[a-f0-9]{64}',ticket):
            raise HTTPException(422,'otp_invalid')
        if not self.firebase or not self.firebase.ready:
            raise HTTPException(503,'otp_unavailable')
        digest = ('return:' if finish else 'ios:') + hashlib.sha256(ticket.encode()).hexdigest()
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("""SELECT id,owner,phone,login_peer FROM listing_phone_checks
                WHERE digest=? AND state='browser_sending' AND sent=0 AND created>?""",
                (digest,int(time.time())-(180 if finish else 120))).fetchone()
            if not row:
                raise HTTPException(422,'otp_expired')
            if not finish:
                new_ticket = secrets.token_hex(32)
                db.execute('UPDATE listing_phone_checks SET digest=? WHERE id=?',
                           ('return:'+hashlib.sha256(new_ticket.encode()).hexdigest(),row['id']))
                return dict(phone=row['phone'],firebase=self.firebase.web_config(),ticket=new_ticket)
        return self.delivery(row['owner'],row['phone'],{**data,'challenge':row['id']},
                             login=bool(row['login_peer']),digest=digest)

    def delivery(self, owner, phone, data, *, login=False, digest=''):
        """Finish one SDK attempt, or claim its reservation once for Vonage."""
        key = data.get('challenge')
        if not isinstance(key, str) or not re.fullmatch(r'[0-9a-f]{32}', key):
            raise HTTPException(422, 'otp_invalid')
        session, reason = data.get('verification_id'), data.get('failure')
        if (session is None) == (reason is None):
            raise HTTPException(422, 'otp_invalid')
        if session is not None and (not isinstance(session,str) or not re.fullmatch(r'[!-~]{1,6000}', session)):
            raise HTTPException(422, 'otp_invalid')
        pending = dict(challenge=key, verified=False, retry_after=RESEND_DELAY, expires_in=CODE_LIFETIME)
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("""SELECT c.created FROM listing_phone_checks c
                JOIN listing_sms_consent s ON s.request_id=c.id
                WHERE c.id=? AND c.owner=? AND c.phone=? AND c.state='browser_sending'
                AND c.sent=0 AND c.tries=0 AND c.digest=? AND s.notice=? AND c.created>?""",
                (key,owner,phone,digest,ROUTED_LOGIN if login else ROUTED_SMS,int(time.time())-CODE_LIFETIME)).fetchone()
            if not row:
                raise HTTPException(422,'otp_expired')
            if session:
                sid = 'firebase:' + session
                if db.execute('SELECT 1 FROM listing_phone_checks WHERE provider_sid=?',(sid,)).fetchone():
                    raise HTTPException(422,'otp_expired')
                db.execute("UPDATE listing_phone_checks SET state='pending',sent=1,digest='',provider_sid=? WHERE id=?",(sid,key))
                db.execute("""UPDATE listing_phone_checks SET state='closed' WHERE owner=? AND phone=?
                    AND state='pending' AND id!=?""",(owner,phone,key))
                return {**pending,'provider':'firebase'}
            switch = isinstance(reason,str) and reason in FAILOVER and self.sender.ready
            db.execute("UPDATE listing_phone_checks SET state=?,digest='' WHERE id=?",('sending' if switch else 'closed',key))
        if not switch:
            detail = reason if reason in ('otp_captcha','otp_limit','otp_mobile','otp_network','otp_route') else 'otp_unavailable'
            raise HTTPException(429 if detail=='otp_limit' else 422, detail, headers={'Retry-After':str(RESEND_DELAY)})
        logging.getLogger(__name__).info('SMS technical fallback: %s',reason)
        return self._dispatch(key,owner,phone,data.get('language'),None,{**pending,'provider':'vonage'})

    def browser_failure(self, owner, key, reason, stage=None):
        if not isinstance(key, str) or not re.fullmatch(r'[0-9a-f]{32}', key):
            raise HTTPException(422, 'otp_invalid')
        with closing(self.connect()) as db, db:
            closed = db.execute("""UPDATE listing_phone_checks SET state='closed'
                WHERE id=? AND owner=? AND state='browser_sending'""", (key,owner)).rowcount
        if closed:
            FirebasePhone.log_browser_failure(reason, stage, key[-8:].upper())

    def confirm(self, owner, phone, key, code, session=None, *, login=None):
        if not isinstance(key, str) or not re.fullmatch(r'[a-f0-9]{32}', key) or not isinstance(code, str) or not re.fullmatch(r'\d{6}', code):
            raise HTTPException(422, 'otp_invalid')
        code = ''.join(str(int(c)) for c in code)
        now = int(time.time())
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("""SELECT created,tries,digest,state,provider_sid,login_peer FROM listing_phone_checks
                                WHERE id=? AND owner=? AND phone=? AND (sent=1 OR state='browser_sending')""", (key,owner,phone)).fetchone()
            if (not row or row['state'] not in ('pending','legacy','browser_sending') or row['created']+CODE_LIFETIME <= now
                    or row['tries'] >= 5 or bool(row['login_peer']) != (login is not None)):
                raise HTTPException(422, 'otp_expired')
            state, provider_sid = row['state'], row['provider_sid']
            if self.firebase and state == 'browser_sending':
                raise HTTPException(422, 'otp_expired')
            if login is not None and (state!='pending' or not (provider_sid.startswith('vonage:') or
                    (self.firebase and provider_sid.startswith('firebase:')))):
                raise HTTPException(422, 'otp_expired')
            if state == 'browser_sending':
                if not isinstance(session, str) or not re.fullmatch(r'[!-~]{1,8192}', session):
                    raise HTTPException(422, 'otp_invalid')
                provider_sid = 'firebase:' + session
                if db.execute('SELECT 1 FROM listing_phone_checks WHERE provider_sid=?', (provider_sid,)).fetchone():
                    raise HTTPException(422, 'otp_expired')
                # Pin this Firebase session for every code attempt on this challenge.
                state = 'pending'
                db.execute("UPDATE listing_phone_checks SET state=?,sent=1,provider_sid=? WHERE id=?",
                           (state,provider_sid,key))
            db.execute('UPDATE listing_phone_checks SET tries=tries+1 WHERE id=?', (key,))
        if state == 'legacy':
            expected = hmac.new(self.legacy_secret, f'findzia-listing-phone:{key}:{code}'.encode(), hashlib.sha256).hexdigest()
            matched = bool(self.legacy_secret) and hmac.compare_digest(row['digest'],expected)
        else:
            provider = self.firebase if self.firebase and provider_sid.startswith('firebase:') else self.sender
            if provider is self.firebase and not provider.ready:
                raise HTTPException(503, 'otp_unavailable')
            matched = provider.check(provider_sid, phone, code)
        if not matched:
            raise HTTPException(422, 'otp_expired' if row['tries'] == 4 else 'otp_invalid')
        with closing(self.connect()) as db, db:
            completed = int(time.time())
            changed = db.execute("""UPDATE listing_phone_checks SET state='approved',digest=''
                                WHERE id=? AND state=? AND created>?""",(key,state,completed-CODE_LIFETIME))
            if not changed.rowcount:
                raise HTTPException(422, 'otp_expired')
            result = {}
            if login is not None:
                # Only the request that consumed the challenge can mint a session.
                result = login(phone)
                owner = result['member']['id']
                db.execute('UPDATE listing_phone_checks SET owner=? WHERE id=?',(owner,key))
                db.execute('UPDATE listing_sms_consent SET owner=? WHERE request_id=?',(owner,key))
            db.execute('INSERT OR REPLACE INTO listing_verified_phones(owner,phone,expires) VALUES(?,?,?)',
                       (owner,phone,completed+VERIFIED_LIFETIME))
        return {**result,'verified':True}
