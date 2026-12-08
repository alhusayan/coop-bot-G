"""One-time codes for the phone number displayed on an advertiser's listings."""
import hashlib
import hmac
import os
import re
import secrets
import time
from contextlib import closing

import phonenumbers
import requests
from fastapi import HTTPException

CODE_LIFETIME = 300
VERIFIED_LIFETIME = 30 * 86400
RESEND_DELAY = 60
TEMPLATE = 'findzia_phone_code'
LANGUAGES = ('ar', 'en_US')


def contact_number(value, country):
    try:
        if not isinstance(value, str) or not re.fullmatch(r'[+\d() .-]{5,32}', value):
            raise ValueError()
        number = phonenumbers.parse(value, country.upper())
        if not phonenumbers.is_valid_number(number):
            raise ValueError()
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
        CREATE TABLE IF NOT EXISTS listing_draft_usage(owner TEXT NOT NULL, created INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS listing_draft_owner ON listing_draft_usage(owner,created);
        CREATE INDEX IF NOT EXISTS listing_draft_date ON listing_draft_usage(created);
    """)
    db.execute('BEGIN IMMEDIATE')
    if db.execute("INSERT OR IGNORE INTO listing_migrations VALUES('require_verified_contact')").rowcount:
        # Existing published listings retain their URL. Pending ones need proof before publication.
        db.execute("""UPDATE listings SET state='changes',reason='verify_phone',lease='',fingerprint='legacy:'||id
                      WHERE state='queued'""")
    db.commit()


def verified(db, owner, phone, now):
    return bool(db.execute('SELECT 1 FROM listing_verified_phones WHERE owner=? AND phone=? AND expires>?',
                           (owner, phone, now)).fetchone())


class PhoneChecks:
    def __init__(self, connect, sender, secret=None):
        self.connect, self.sender = connect, sender
        self.secret = secret if secret is not None else (os.getenv('FINDZIA_OTP_SECRET') or os.getenv('WHATSAPP_TOKEN') or '').encode()

    def digest(self, key, code):
        if not self.secret:
            raise HTTPException(503, 'otp_unavailable')
        return hmac.new(self.secret, f'findzia-listing-phone:{key}:{code}'.encode(), hashlib.sha256).hexdigest()

    def request(self, owner, phone, language):
        now = int(time.time())
        key, code = secrets.token_hex(16), f'{secrets.randbelow(1_000_000):06d}'
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            if verified(db, owner, phone, now):
                return {'verified': True}
            if not self.sender.ready:
                raise HTTPException(503, 'otp_unavailable')
            for column, value in [('owner', owner), ('phone', phone)]:
                count, latest = db.execute(f'SELECT count(*),max(created) FROM listing_phone_checks WHERE {column}=? AND created>?',
                                           (value, now-86400)).fetchone()
                if count >= 8 or (latest is not None and now-latest < RESEND_DELAY):
                    raise HTTPException(429, 'otp_limit')
            if db.execute('SELECT count(*) FROM listing_phone_checks WHERE created>?', (now-3600,)).fetchone()[0] >= 100:
                raise HTTPException(429, 'otp_limit')
            db.execute("UPDATE listing_phone_checks SET digest='' WHERE owner=? AND phone=?", (owner,phone))
            db.execute('INSERT INTO listing_phone_checks(id,owner,phone,created,digest) VALUES(?,?,?,?,?)',
                       (key, owner, phone, now, self.digest(key, code)))
        try:
            self.sender.send(phone, code, language)
        except Exception:
            raise HTTPException(503, 'otp_unavailable') from None
        with closing(self.connect()) as db, db:
            db.execute('UPDATE listing_phone_checks SET sent=1 WHERE id=?', (key,))
        return {'verified': False, 'challenge': key, 'retry_after': RESEND_DELAY, 'expires_in': CODE_LIFETIME}

    def confirm(self, owner, phone, key, code):
        if not isinstance(key, str) or not re.fullmatch(r'[a-f0-9]{32}', key) or not isinstance(code, str) or not re.fullmatch(r'\d{6}', code):
            raise HTTPException(422, 'otp_invalid')
        code = ''.join(str(int(c)) for c in code)
        now = int(time.time())
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT created,tries,digest FROM listing_phone_checks WHERE id=? AND owner=? AND phone=? AND sent=1',
                             (key, owner, phone)).fetchone()
            if not row or row['created'] + CODE_LIFETIME <= now or row['tries'] >= 5 or not row['digest']:
                raise HTTPException(422, 'otp_expired')
            matched = hmac.compare_digest(row['digest'], self.digest(key, code))
            db.execute("UPDATE listing_phone_checks SET tries=tries+1,digest=CASE WHEN ? OR tries>=4 THEN '' ELSE digest END WHERE id=?", (matched, key))
            if matched:
                db.execute('INSERT OR REPLACE INTO listing_verified_phones(owner,phone,expires) VALUES(?,?,?)',
                           (owner,phone,now+VERIFIED_LIFETIME))
        if not matched:
            raise HTTPException(422, 'otp_expired' if row['tries'] == 4 else 'otp_invalid')
        return {'verified': True}


class WhatsAppCodes:
    """Provision copy-code authentication templates only for the configured sender's WABA."""
    def __init__(self):
        self.sender = os.getenv('PHONE_NUMBER_ID', '')
        self.account = os.getenv('FINDZIA_OTP_WABA_ID', '')
        self.token = os.getenv('WHATSAPP_TOKEN', '')
        version = os.getenv('WHATSAPP_GRAPH_VERSION', 'v25.0').strip().lstrip('v')
        self.base = 'https://graph.facebook.com/v' + (version if re.fullmatch(r'\d+\.\d+',version) else '25.0')
        self.approved = {}
        self.state = 'unconfigured'
        self.name = os.getenv('FINDZIA_OTP_TEMPLATE', TEMPLATE)
        self.error_code = None
        self.step = 'configuration'

    @property
    def ready(self):
        return bool(self.approved)

    def api(self, method, path, **kwargs):
        res = requests.request(method, self.base+'/'+path, headers={'Authorization':'Bearer '+self.token},
                               timeout=(3, 7), allow_redirects=False, **kwargs)
        if not res.ok:
            try:
                self.error_code = int(res.json()['error']['code'])
            except (ValueError, KeyError, TypeError):
                self.error_code = res.status_code
            raise RuntimeError('whatsapp_request_failed')
        return res.json()

    def refresh(self):
        if not (self.sender.isdecimal() and self.account.isdecimal() and self.token):
            return
        try:
            self.step = 'sender'
            numbers = self.api('GET', self.account+'/phone_numbers', params={'fields':'id','limit':100})
            if not any(item.get('id') == self.sender for item in numbers.get('data', [])):
                self.approved, self.state = {}, 'sender_mismatch'
                return
            self.step = 'templates'
            templates = self.api('GET', self.account+'/message_templates', params={
                'name':self.name, 'fields':'name,category,language,status', 'limit':100})
            rows = {item['language']:item for item in templates.get('data',[]) if item.get('name') == self.name}
            states = []
            approved = {}
            for lang in LANGUAGES:
                row = rows.get(lang)
                if row is None and self.name == TEMPLATE:
                    self.step = 'create_'+lang
                    row = self.api('POST', self.account+'/message_templates', json={
                        'name':self.name, 'category':'AUTHENTICATION', 'language':lang,
                        'components':[{'type':'BODY','add_security_recommendation':True},
                                      {'type':'FOOTER','code_expiration_minutes':CODE_LIFETIME//60},
                                      {'type':'BUTTONS','buttons':[{'type':'OTP','otp_type':'COPY_CODE'}]}]})
                row = row or {}
                status = row.get('status','MISSING')
                states.append(status)
                if status == 'APPROVED' and row.get('category') == 'AUTHENTICATION':
                    approved[lang] = self.name
            self.approved = approved
            self.state = 'ready' if approved else ('pending' if 'PENDING' in states else 'template_unavailable')
            self.error_code = None
        except (requests.RequestException, ValueError, KeyError, TypeError, RuntimeError):
            self.state = 'ready' if self.ready else 'provider_unavailable'

    def send(self, phone, code, language):
        approved = self.approved
        lang = 'ar' if language == 'ar' else 'en_US'
        if lang not in approved:
            lang = next(iter(approved))
        parameter = {'type':'text','text':code}
        result = self.api('POST', self.sender+'/messages', json={
            'messaging_product':'whatsapp','to':phone.lstrip('+'),'type':'template',
            'template':{'name':approved[lang],'language':{'code':lang},'components':[
                {'type':'body','parameters':[parameter]},
                {'type':'button','sub_type':'url','index':'0','parameters':[parameter]}]}})
        if not (result.get('messages') and result['messages'][0].get('id')):
            raise RuntimeError('whatsapp_delivery_unconfirmed')
