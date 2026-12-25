"""Durable, moderated local product and trade listings."""
import asyncio
import base64
import hashlib
import io
import json
import os
import re
import sqlite3
import time
import unicodedata
import uuid
from contextlib import closing
from decimal import Decimal, InvalidOperation
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse, Response
from PIL import Image, ImageOps, ImageStat

import findzia_bulk
import findzia_discover
import findzia_listing_market as market_tree
import findzia_messages
from findzia_service_photo import normalize_photo
from findzia_listing_review import LABELS, LISTING_LANGUAGES
from findzia_firebase_phone import FirebasePhone
from findzia_vonage_phone import VonagePhone
from findzia_listing_phone import ROUTED_LOGIN, ROUTED_SMS, LOGIN_CONSENT, SMS_CONSENT, PhoneChecks, TwilioVerify, contact_number, initialize as initialize_checks, verified

PUBLIC = 'https://findzia.com/listing?id='
API = 'https://api.findzia.com/api/listings'
SITE_MARKETS = json.loads((Path(__file__).parent/'frontend/source/findzia-markets.json').read_text())
DAY = 86400
DIGITS = str.maketrans('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹٫', '01234567890123456789.')
ARABIC = str.maketrans({'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ى': 'ي', 'ة': 'ه', 'ـ': ''})
FILLER = set('a an the to of for with in and near me find buy sell new used want looking repair service services professional local my for sale i need please شراء بيع اريد ابي ابحث عن من في مع على عند جديد مستعمل فني خدمه خدمات تصليح تركيب صيانه بالقرب قريب لو سمحت'.split())
BORING = re.compile(r'(<|>|https?://|www\.|[\w.+-]+@[\w.-]+\.\w+|(?:\d[\s()-]*){8,})', re.I)


def words(text):
    text = ''.join(c for c in unicodedata.normalize('NFKD', text.casefold().translate(DIGITS).translate(ARABIC))
                   if unicodedata.category(c) != 'Mn')
    result = []
    for token in re.findall(r'[^\W_]+', text):
        if len(token) > 3 and token.startswith('ال'):
            token = token[2:]
        if len(token) > 4 and token.isascii() and token.endswith('s') and not token.endswith('ss'):
            token = token[:-1]
        if len(token) > 1 and len(token) < 64 and token not in FILLER:
            result.append(token)
    return list(dict.fromkeys(result))


def photo_signature(raw):
    with Image.open(io.BytesIO(raw)) as source:
        if source.width * source.height > 20_000_000:
            raise ValueError('photo')
        img = ImageOps.exif_transpose(source).convert('RGB')
        gray = img.convert('L').resize((9, 8), Image.Resampling.LANCZOS)
        if ImageStat.Stat(gray).stddev[0] < 12:
            return '', b''
        pixels = gray.tobytes()
        bits = sum((pixels[row * 9 + col] > pixels[row * 9 + col + 1]) << (row * 8 + col)
                   for row in range(8) for col in range(8))
        return f'{bits:016x}', img.resize((8, 8), Image.Resampling.LANCZOS).tobytes()


def image_bands(signature):
    return [f'@{index}:{signature[index:index + 4]}' for index in range(0, 16, 4)] if signature else []


def field(payload, key, minimum, maximum):
    text = payload.get(key, '')
    if not isinstance(text, str):
        raise HTTPException(422, key)
    text = ' '.join(text.split())
    if not minimum <= len(text) <= maximum or any(unicodedata.category(c) in ('Cc', 'Cf') and c not in '\u200c\u200d' for c in text):
        raise HTTPException(422, key)
    if BORING.search(text):
        raise HTTPException(422, 'private_text')
    return text


def search_keywords(payload):
    value = field(payload, 'keywords', 0, 240)
    terms = list(dict.fromkeys(part.strip() for part in re.split('[,،]', value) if part.strip()))
    if len(terms) > 8 or any(len(term) > 40 for term in terms):
        raise HTTPException(422, 'keywords')
    return ', '.join(terms)


CHANNELS = ('allow_chat', 'allow_call', 'allow_sms')


def require_contact(choices, whatsapp, email):
    if not (any(choices[k] for k in CHANNELS) or whatsapp or email):
        raise HTTPException(422, 'contact_required')


def seller_contacts(payload, member):
    """Publish only the exact account values the advertiser opted to display."""
    result = {}
    for key in ('name', 'email'):
        column = 'seller_' + key
        value = payload.get(column, '')
        if value != '' and (not isinstance(value, str) or value != member.get(key)):
            raise HTTPException(422, 'contact_changed')
        result[column] = value
    if result['seller_name']:
        field(result, 'seller_name', 1, 100)
    email = result['seller_email']
    if email and (not re.fullmatch(r'[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+', email)
                  or email.lower().endswith(('@privaterelay.appleid.com', '@private.icloud.com'))):
        raise HTTPException(422, 'contact_changed')
    # Older clients only supply WhatsApp and consent to a public phone number.
    if any(key in payload for key in CHANNELS):
        if any(type(payload.get(key)) is not bool for key in (*CHANNELS, 'whatsapp')):
            raise HTTPException(422, 'invalid')
        require_contact(payload, payload['whatsapp'], email)
        result.update({key: int(payload[key]) for key in CHANNELS})
    return result


def number_free(payload):
    # Older clients that omit channel choices still need a verified phone.
    return all(payload.get(key) is False for key in ('whatsapp', 'allow_call', 'allow_sms'))


def prepare(payload, currencies, decimals, originals=()):
    kind = payload.get('kind')
    country = payload.get('country')
    if kind not in ('product', 'service') or not isinstance(country, str) or country.lower() not in currencies:
        raise HTTPException(422, 'market')
    if payload.get('consent') is not True:
        raise HTTPException(422, 'consent')
    country = country.lower()
    title = field(payload, 'title', 2, 90)
    description = field(payload, 'description', 2 if kind == 'service' else 0, 300)
    area = field(payload, 'area', 2 if kind == 'service' else 0, 72)
    phone = '' if number_free(payload) else contact_number(payload.get('phone'), country, markets=currencies)
    price, currency = '', ''
    if kind == 'product':
        currency = currencies[country]
        try:
            value = str(payload.get('price', '')).strip().translate(DIGITS)
            if not re.fullmatch(r'\d{1,10}(?:[.,]\d{1,3})?', value):
                raise ValueError()
            amount = Decimal(value.replace(',', '.'))
            places = decimals.get(currency, 2)
            if amount <= 0 or amount != amount.quantize(Decimal(1).scaleb(-places)):
                raise ValueError()
            price = f'{amount:.{places}f}'
        except (ValueError, InvalidOperation):
            raise HTTPException(422, 'price') from None
    def image(value):
        # Keep existing JPEGs byte-for-byte. References are scoped to the owner's current ad.
        if isinstance(value, dict):
            index = value.get('original')
            if type(index) is int and 0 <= index < len(originals):
                return originals[index]
            raise HTTPException(422, 'photo')
        try:
            return base64.b64decode(normalize_photo(value), validate=True)
        except ValueError:
            raise HTTPException(422, 'photo') from None
    photo = image(payload['photo']) if payload.get('photo') else None
    if kind == 'product' and not photo:
        raise HTTPException(422, 'photo')
    extras = payload.get('extra_photos', [])
    if not isinstance(extras, list) or len(extras) > 4 or (extras and not photo):
        raise HTTPException(422, 'photo')
    extras = [image(item) for item in extras]
    path = payload.get('market_path', '')
    if not isinstance(path, str) or (path and (kind != 'product' or path not in market_tree.NODES)):
        raise HTTPException(422, 'market_path')
    # The first approval starts the term. A client cannot set or extend it.
    return dict(offer_until='', expires_at=0, market_path=path,
                extra_photos=extras, kind=kind, country=country, title=title, description=description, area=area,
                keywords=search_keywords(payload) if kind == 'product' else '', phone=phone, whatsapp=int(payload.get('whatsapp') is True),
                price=price, currency=currency, photo=photo)


# Older clients automatically render both Call and SMS for any nonempty phone.
PUBLIC_FIELDS = """id,kind,country,coalesce(nullif(published,0),created) AS published,offer_until,expires_at,
    title,description,area,price,currency,allow_chat,allow_call,allow_sms,whatsapp,
    CASE WHEN allow_call AND allow_sms THEN phone ELSE '' END AS phone,
    CASE WHEN allow_call OR allow_sms OR whatsapp THEN phone ELSE '' END AS contact_phone,
    seller_name,seller_email,photo IS NOT NULL AS has_photo"""
OWNER_FIELDS = "id,kind,title,CASE WHEN state IN ('queued','approved') AND expires_at>0 AND expires_at<=unixepoch() THEN 'expired' ELSE state END AS state,reason,created,published,offer_until,expires_at"


class Listings:
    def __init__(self, path):
        self.path = path
        self.ready = False

    def connect(self):
        db = sqlite3.connect(self.path, timeout=3)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        return db

    def initialize(self):
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS listings(
                    id TEXT PRIMARY KEY, owner TEXT NOT NULL, fingerprint TEXT NOT NULL,
                    kind TEXT NOT NULL, country TEXT NOT NULL, title TEXT NOT NULL,
                    description TEXT NOT NULL, area TEXT NOT NULL, price TEXT NOT NULL,
                    currency TEXT NOT NULL, phone TEXT NOT NULL, whatsapp INTEGER NOT NULL,
                    photo BLOB, state TEXT NOT NULL DEFAULT 'queued', reason TEXT NOT NULL DEFAULT '',
                    created INTEGER NOT NULL, due INTEGER NOT NULL, lease TEXT NOT NULL DEFAULT '',
                    attempts INTEGER NOT NULL DEFAULT 0, areas TEXT NOT NULL DEFAULT '',
                    signature TEXT NOT NULL DEFAULT '', thumbnail BLOB);
                CREATE UNIQUE INDEX IF NOT EXISTS listing_duplicate ON listings(fingerprint) WHERE state!='withdrawn';
                CREATE INDEX IF NOT EXISTS listing_owner ON listings(owner,created);
                CREATE INDEX IF NOT EXISTS listing_contact ON listings(phone,kind,country,state);
                CREATE TABLE IF NOT EXISTS listing_photos(
                    listing TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
                    position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 4), photo BLOB NOT NULL,
                    PRIMARY KEY(listing,position)) WITHOUT ROWID;
                CREATE TABLE IF NOT EXISTS listing_instagram(
                    listing TEXT PRIMARY KEY REFERENCES listings(id) ON DELETE CASCADE,
                    source_hash TEXT NOT NULL);
                CREATE INDEX IF NOT EXISTS listing_instagram_source ON listing_instagram(source_hash);
                CREATE TABLE IF NOT EXISTS listing_copy(
                    listing TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
                    lang TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
                    area TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY(listing,lang)) WITHOUT ROWID;
                CREATE INDEX IF NOT EXISTS listing_browse ON listings(country,state,created DESC,id DESC);
                CREATE INDEX IF NOT EXISTS listing_queue ON listings(state,due);
                CREATE TABLE IF NOT EXISTS terms(
                    kind TEXT NOT NULL,country TEXT NOT NULL,term TEXT NOT NULL,
                    listing TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
                    PRIMARY KEY(kind,country,term,listing)) WITHOUT ROWID;
                CREATE INDEX IF NOT EXISTS terms_by_listing ON terms(listing);
                CREATE TABLE IF NOT EXISTS listing_import_usage(owner TEXT,action TEXT,created INTEGER);
                CREATE INDEX IF NOT EXISTS import_usage_date ON listing_import_usage(created);
                CREATE TABLE IF NOT EXISTS listing_erased_owners(owner_hash TEXT PRIMARY KEY,created INTEGER NOT NULL);
            """)
            db.executescript(findzia_messages.SCHEMA)
            initialize_checks(db)
            with db:
                db.execute('BEGIN IMMEDIATE')
                # Refresh earlier Arabic translations in place, keeping them visible until ready.
                if 'pending' not in {r[1] for r in db.execute('PRAGMA table_info(listing_copy)')}:
                    db.execute('ALTER TABLE listing_copy ADD COLUMN pending INTEGER NOT NULL DEFAULT 1')
                    db.execute("UPDATE listing_copy SET pending=0 WHERE title!='' AND lang!='ar'")
                    db.execute("UPDATE listing_copy SET due=0 WHERE title!='' AND lang='ar'")
                db.execute('CREATE INDEX IF NOT EXISTS listing_copy_pending ON listing_copy(due,listing) WHERE pending=1')
                for lang in ('en','ar'):
                    db.execute("""INSERT OR IGNORE INTO listing_copy(listing,lang)
                        SELECT id,? FROM listings WHERE state='approved'""", (lang,))
                columns = {row[1] for row in db.execute('PRAGMA table_info(listings)')}
                for name in ('published', 'expires_at', 'bulk'):
                    if name not in columns:
                        db.execute(f'ALTER TABLE listings ADD COLUMN {name} INTEGER NOT NULL DEFAULT 0')
                # Preserve the contact methods advertised on existing listings.
                for name in CHANNELS:
                    if name not in columns:
                        db.execute(f'ALTER TABLE listings ADD COLUMN {name} INTEGER NOT NULL DEFAULT 1')
                if 'offer_until' not in columns:
                    db.execute("ALTER TABLE listings ADD COLUMN offer_until TEXT NOT NULL DEFAULT ''")
                db.execute('CREATE INDEX IF NOT EXISTS listing_expiry ON listings(expires_at) WHERE expires_at>0')
                # Give legacy listings without an end date a full term from rollout.
                db.execute("UPDATE listings SET expires_at=unixepoch()+? WHERE state='approved' AND expires_at=0", (30*DAY,))
                if 'classification_attempts' not in columns:
                    db.execute('ALTER TABLE listings ADD COLUMN classification_attempts INTEGER NOT NULL DEFAULT 0')
                if 'card_photo' not in columns:
                    db.execute('ALTER TABLE listings ADD COLUMN card_photo BLOB')
                for column in ('keywords', 'seller_name', 'seller_email', *LABELS):
                    if column not in columns:
                        db.execute(f"ALTER TABLE listings ADD COLUMN {column} TEXT NOT NULL DEFAULT ''")
                if 'market_path' not in columns:
                    db.execute("ALTER TABLE listings ADD COLUMN market_path TEXT NOT NULL DEFAULT ''")
                    for old in db.execute("""SELECT id,section_en,section_ar,category_en,category_ar
                            FROM listings WHERE kind='product' AND state='approved'
                            AND (expires_at=0 OR expires_at>unixepoch())""").fetchall():
                        path = market_tree.legacy_path(old)
                        if path:
                            self.assign_market(db, old['id'], path)
                        else:
                            db.execute("UPDATE listings SET classification_attempts=0 WHERE id=?", (old['id'],))
                db.execute("CREATE INDEX IF NOT EXISTS listing_branch ON listings(country,state,market_path)")
            os.chmod(self.path, 0o600)
            self.ready = True

    @staticmethod
    def assign_market(db, key, path):
        if path not in market_tree.NODES:
            return
        updated = db.execute("""UPDATE listings SET section_en=?,section_ar=?,category_en=?,category_ar=?,market_path=?
            WHERE id=? AND kind='product' AND state='approved' AND market_path=''""",
            (*market_tree.labels(path), path, key))
        if updated.rowcount:
            db.executemany("""INSERT OR IGNORE INTO terms SELECT kind,country,?,id FROM listings WHERE id=?""",
                ((term,key) for term in words(' '.join(market_tree.terms(path)))))

    @staticmethod
    def edit_revision(row):
        # Duplicate detection ignores casing and some optional contact settings.
        # Include them here so an older editor cannot restore a removed contact.
        fields = ('fingerprint','market_path','title','description','area','keywords','whatsapp','seller_name','seller_email',*CHANNELS)
        return hashlib.sha256(json.dumps([row[k] for k in fields]).encode()).hexdigest()

    def edit_data(self, owner, key, *, encoded=False):
        with closing(self.connect()) as db:
            db.execute('BEGIN')
            row = db.execute("""SELECT kind,country,title,description,keywords,area,price,phone,whatsapp,
                allow_chat,allow_call,allow_sms,seller_name,seller_email,offer_until,fingerprint,market_path,photo FROM listings
                WHERE id=? AND owner=? AND state IN ('approved','queued','changes','rejected')
                AND (expires_at=0 OR expires_at>unixepoch())""", (key, owner)).fetchone()
            if not row:
                raise HTTPException(404, 'missing')
            draft = dict(row)
            cover = draft.pop('photo')
            photos = [cover] if cover else []
            photos.extend(r[0] for r in db.execute(
                'SELECT photo FROM listing_photos WHERE listing=? ORDER BY position', (key,)))
        if not encoded:
            return photos
        images = [base64.b64encode(raw).decode('ascii') for raw in photos]
        draft['revision'] = self.edit_revision(draft)
        del draft['fingerprint']
        return dict(draft, photo=images[0] if images else '', extra_photos=images[1:])

    def submit(self, owner, ad, *, bulk=False, ig_key='', edit_id=None, revision=None):
        if ig_key!='' and (not bulk or not isinstance(ig_key,str) or not re.fullmatch('[a-f0-9]{64}',ig_key)):
            raise HTTPException(422,'invalid')
        if bulk and (ad['kind']!='product' or ad.get('extra_photos')):
            raise HTTPException(422, 'invalid')
        # Keep the existing duplicate fingerprint independent of category changes.
        data = {key: value for key, value in ad.items() if key not in ('market_path', 'photo', 'extra_photos', 'seller_name', 'seller_email', 'expires_at', *CHANNELS) and (key not in ('keywords','offer_until') or value)}
        if not ad['phone']:
            data['owner'] = owner
        digest = hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False).casefold().encode())
        digest.update(ad['photo'] or b'')
        extras = ad.get('extra_photos', [])
        for image in extras:
            digest.update(hashlib.sha256(image).digest())
        fingerprint, now = digest.hexdigest(), int(time.time())
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute('SELECT 1 FROM listing_erased_owners WHERE owner_hash=?',(hashlib.sha256(owner.encode()).hexdigest(),)).fetchone():
                raise HTTPException(401,'session_expired')
            if ad['phone'] and not verified(db, owner, ad['phone'], now):
                raise HTTPException(403, 'verify_phone')
            if ad.get('expires_at') and ad['expires_at']<=now:
                raise HTTPException(422, 'offer_date')
            db.execute("""UPDATE listings SET state='expired',fingerprint=id,lease='' WHERE (owner=? OR (phone<>'' AND phone=?))
                AND state IN ('queued','approved') AND expires_at>0 AND expires_at<=?""", (owner,ad['phone'],now))
            if edit_id is not None:
                before = db.execute("""SELECT fingerprint,market_path,kind,bulk,title,description,area,keywords,expires_at,offer_until,
                    whatsapp,allow_chat,allow_call,allow_sms,seller_name,seller_email FROM listings WHERE owner=? AND id=?
                    AND state IN ('approved','queued','changes','rejected')
                    AND (expires_at=0 OR expires_at>?)""", (owner,edit_id,now)).fetchone()
                if not before:
                    raise HTTPException(404,'missing')
                if before['kind'] != ad['kind'] or self.edit_revision(before) != revision:
                    raise HTTPException(409,'edit_changed')
            ad = {'market_path':'', **{k: before[k] if edit_id is not None else 1 for k in CHANNELS}, **ad}
            if edit_id is not None:
                ad.update(expires_at=before['expires_at'], offer_until=before['offer_until'])
            require_contact(ad, ad['whatsapp'], ad.get('seller_email'))
            if not ad['phone'] and (ad['allow_call'] or ad['allow_sms'] or ad['whatsapp']):
                raise HTTPException(403, 'verify_phone')
            existing = db.execute(f"SELECT owner,{OWNER_FIELDS} FROM listings WHERE fingerprint=? AND state!='withdrawn'", (fingerprint,)).fetchone()
            if existing and edit_id is not None and existing['id'] != edit_id:
                raise HTTPException(409, 'duplicate')
            if existing and edit_id is None:
                if existing['owner'] != owner:
                    raise HTTPException(409, 'duplicate')
                result = dict(existing)
                del result['owner']
                result['is_new'] = False
                return result
            if ig_key and db.execute("""SELECT 1 FROM listing_instagram i JOIN listings l ON l.id=i.listing
                    WHERE l.owner=? AND i.source_hash=? AND l.state IN ('queued','approved') LIMIT 1""",
                    (owner,ig_key)).fetchone():
                raise HTTPException(409,'duplicate')
            # A price or WhatsApp toggle cannot turn the same active advert into a second offer.
            comparable = db.execute("SELECT id,title,description,area FROM listings WHERE (owner=? OR (phone<>'' AND phone=?)) AND kind=? AND country=? AND state IN ('queued','approved')",
                                    (owner, ad['phone'], ad['kind'], ad['country']))
            identity = tuple(words(ad['title']))
            for previous in comparable:
                if previous['id'] == edit_id:
                    continue
                if tuple(words(previous['title'])) != identity:
                    continue
                if ad['kind'] == 'service' and set(words(previous['description'])) != set(words(ad['description'])):
                    continue
                if previous['area'].casefold() == ad['area'].casefold():
                    raise HTTPException(409, 'duplicate')
            if edit_id is not None:
                # Invalidate old review leases and all derived content in the same transaction.
                attempts = db.execute("""SELECT count(*),count(CASE WHEN created>? THEN 1 END)
                    FROM listing_import_usage WHERE owner=? AND action='edit' AND created>?""",
                    (now-600,owner,now-DAY)).fetchone()
                if attempts[0]>= (100 if before['bulk'] else 20) or attempts[1]>= (100 if before['bulk'] else 5):
                    raise HTTPException(429,'slow_down')
                db.execute("INSERT INTO listing_import_usage VALUES(?, 'edit', ?)", (owner,now))
                db.execute("""UPDATE listings SET fingerprint=:fingerprint,country=:country,title=:title,
                    description=:description,keywords=:keywords,area=:area,price=:price,currency=:currency,
                    phone=:phone,whatsapp=:whatsapp,allow_chat=:allow_chat,allow_call=:allow_call,allow_sms=:allow_sms,
                    seller_name=:seller_name,seller_email=:seller_email,
                    photo=:photo,offer_until=:offer_until,expires_at=:expires_at,due=:now,
                    state='queued',reason='',attempts=0,lease='',areas='',signature='',thumbnail=NULL,
                    card_photo=NULL,section_en='',section_ar='',category_en='',category_ar='',
                    market_path=:market_path,classification_attempts=0 WHERE id=:key AND owner=:owner""",
                    dict(ad,key=edit_id,owner=owner,now=now,fingerprint=fingerprint))
                for table in ('terms','listing_copy','listing_photos'):
                    db.execute(f'DELETE FROM {table} WHERE listing=?', (edit_id,))
                db.executemany("INSERT INTO listing_photos VALUES(?,?,?)",
                               ((edit_id,i,image) for i,image in enumerate(extras,1)))
                return dict(db.execute(f'SELECT {OWNER_FIELDS} FROM listings WHERE id=?', (edit_id,)).fetchone(), is_new=False)
            n, recent = db.execute("SELECT count(*),count(CASE WHEN created>? THEN 1 END) FROM listings WHERE owner=? AND created>?",
                                   (now-600, owner, now-DAY)).fetchone()
            if bulk:
                by_phone = db.execute('SELECT count(*) FROM listings WHERE phone=? AND created>?',
                                      (ad['phone'],now-DAY)).fetchone()[0] if ad['phone'] else 0
                if max(n,by_phone)>=100:
                    raise HTTPException(429, 'bulk_daily')
            elif n >= 20 or recent >= 5:
                raise HTTPException(429, 'slow_down')
            key = uuid.uuid4().hex
            db.execute("""INSERT INTO listings(id,owner,fingerprint,kind,country,title,description,area,
                keywords,price,currency,phone,whatsapp,allow_chat,allow_call,allow_sms,seller_name,seller_email,photo,created,due,bulk,offer_until,expires_at,market_path)
                VALUES(:id,:owner,:fingerprint,:kind,:country,:title,:description,:area,
                :keywords,:price,:currency,:phone,:whatsapp,:allow_chat,:allow_call,:allow_sms,:seller_name,:seller_email,:photo,:created,:created,:bulk,:offer_until,:expires_at,:market_path)""",
                       dict(ad, keywords=ad.get('keywords', ''), seller_name=ad.get('seller_name', ''),
                            seller_email=ad.get('seller_email', ''), bulk=int(bulk), offer_until=ad.get('offer_until',''),
                            expires_at=ad.get('expires_at',0), id=key, owner=owner, fingerprint=fingerprint, created=now))
            if ig_key:
                db.execute('INSERT INTO listing_instagram VALUES(?,?)',(key,ig_key))
            db.executemany("INSERT INTO listing_photos VALUES(?,?,?)",
                           ((key, i, image) for i, image in enumerate(extras, 1)))
            return dict(db.execute(f'SELECT {OWNER_FIELDS} FROM listings WHERE id=?', (key,)).fetchone(), is_new=True)

    def mine(self, owner):
        with closing(self.connect()) as db:
            return [dict(row) for row in db.execute(
                f"SELECT {OWNER_FIELDS},phone<>'' AS has_phone,whatsapp,allow_chat,allow_call,allow_sms,seller_name,seller_email FROM listings WHERE owner=? AND state!='withdrawn' ORDER BY created DESC, rowid DESC LIMIT 100", (owner,))]

    def owned(self, owner, key, draft=False):
        fields = 'kind,country,title,description,keywords,market_path,area,price,phone,whatsapp,allow_chat,allow_call,allow_sms,seller_name,seller_email,offer_until' if draft else OWNER_FIELDS
        with closing(self.connect()) as db:
            row = db.execute(f"SELECT {fields} FROM listings WHERE id=? AND owner=? AND state!='withdrawn'",
                             (key, owner)).fetchone()
        if not row:
            raise HTTPException(404, 'missing')
        return dict(row)

    def update_contacts(self, owner, key, whatsapp, seller_name, seller_email, **choices):
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("SELECT state,seller_name,phone,allow_chat,allow_call,allow_sms FROM listings WHERE id=? AND owner=? AND state IN ('approved','queued') AND (expires_at=0 OR expires_at>unixepoch())",
                             (key, owner)).fetchone()
            if not row:
                raise HTTPException(404, 'missing')
            state = row['state']
            flags = {key: choices.get(key, row[key]) for key in CHANNELS}
            require_contact(flags, whatsapp, seller_email)
            if not row['phone'] and (whatsapp or flags['allow_call'] or flags['allow_sms']):
                raise HTTPException(403, 'verify_phone')
            if row['seller_name'] != seller_name and (seller_name or state == 'queued'):
                # A new public display name is reviewed like other seller-written text.
                state = 'queued'
                db.execute("UPDATE listings SET state='queued',lease='',due=?,attempts=0 WHERE id=?", (int(time.time()), key))
                db.execute('DELETE FROM terms WHERE listing=?', (key,))
            db.execute("UPDATE listings SET whatsapp=?,seller_name=?,seller_email=?,allow_chat=?,allow_call=?,allow_sms=? WHERE id=?",
                       (whatsapp, seller_name, seller_email, *flags.values(), key))
            return {'state':state}

    def withdraw(self, owner, key):
        with closing(self.connect()) as db, db:
            found = db.execute("""UPDATE listings SET state='withdrawn',photo=NULL,thumbnail=NULL,card_photo=NULL,
                signature='',lease='',phone='',seller_email='',seller_name='',title='',description='',keywords='',area='',areas=''
                WHERE id=? AND owner=?""", (key, owner))
            if not found.rowcount:
                raise HTTPException(404, 'missing')
            db.execute('DELETE FROM terms WHERE listing=?', (key,))
            db.execute('DELETE FROM listing_photos WHERE listing=?', (key,))
            db.execute('DELETE FROM listing_copy WHERE listing=?', (key,))

    def use_draft(self, owner, batch_phone=None):
        now = int(time.time())
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute('SELECT 1 FROM listing_erased_owners WHERE owner_hash=?',(hashlib.sha256(owner.encode()).hexdigest(),)).fetchone():
                raise HTTPException(401,'session_expired')
            count, latest = db.execute('SELECT count(*),max(created) FROM listing_draft_usage WHERE owner=? AND created>?',
                                       (owner,now-DAY)).fetchone()
            total = db.execute('SELECT count(*) FROM listing_draft_usage WHERE created>?', (now-3600,)).fetchone()[0]
            guest = owner.startswith('guest-draft:')
            if guest:
                guest_total = db.execute("SELECT count(*) FROM listing_draft_usage WHERE owner LIKE 'guest-draft:%' AND created>?", (now-3600,)).fetchone()[0]
                if guest_total >= 100:
                    raise HTTPException(429, 'draft_limit')
            if batch_phone is not None and (guest or (batch_phone and not verified(db,owner,batch_phone,now))):
                raise HTTPException(403,'verify_phone')
            limit = 100 if batch_phone is not None else (8 if guest else 20)
            if count >= limit or (batch_phone is None and latest and now-latest < 5) or total >= 300:
                raise HTTPException(429, 'draft_limit')
            db.execute('INSERT INTO listing_draft_usage VALUES(?,?)', (owner, now))

    def clean_old(self):
        with closing(self.connect()) as db, db:
            now = int(time.time())
            findzia_messages.cleanup(db,now)
            db.execute('DELETE FROM listing_import_usage WHERE created<=?', (now-DAY,))
            db.execute("""UPDATE listings SET state='expired',fingerprint=id,lease='' WHERE
                state IN ('queued','approved') AND expires_at>0 AND expires_at<=?""", (now,))
            db.execute('DELETE FROM listing_sms_consent WHERE agreed_at<=?', (now-365*DAY,))
            db.execute('DELETE FROM listing_phone_checks WHERE created<=?', (now-DAY,))
            db.execute('DELETE FROM listing_verified_phones WHERE expires<=?', (now,))
            db.execute('DELETE FROM listing_draft_usage WHERE created<=?', (now-DAY,))
            db.execute("DELETE FROM listings WHERE state IN ('withdrawn','changes','rejected','expired') AND CASE WHEN state='expired' THEN expires_at ELSE created END < ?",
                       (int(time.time()) - 30 * DAY,))

    def review_one(self, moderator):
        now = int(time.time())
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("SELECT * FROM listings WHERE state='queued' AND (expires_at=0 OR expires_at>unixepoch()) AND due<=? ORDER BY due,created LIMIT 1", (now,)).fetchone()
            if not row:
                return False
            key, lease = row['id'], uuid.uuid4().hex
            db.execute('UPDATE listings SET lease=?,due=?,attempts=attempts+1 WHERE id=?', (lease, now+120, key))
            row = dict(row)
            row['extra_photos'] = [r[0] for r in db.execute(
                'SELECT photo FROM listing_photos WHERE listing=? ORDER BY position', (key,))]
            row['taxonomy'] = [dict(r) for r in db.execute('''
                SELECT section_en,section_ar,category_en,category_ar FROM listings
                WHERE state='approved' AND kind=? AND section_en!=''
                GROUP BY section_en,category_en ORDER BY count(*) DESC LIMIT 60''', (row['kind'],))] if row['kind']=='service' else []
        try:
            state, reason, tags, areas, *classification = moderator(row)
            labels = (classification and classification[0]) or ('', '', '', '')
            path = ''
            if row['kind']=='product':
                # The seller chooses placement. Moderation still controls publication.
                if row['market_path'] in market_tree.NODES:
                    path = row['market_path']
                elif len(labels)==5 and labels[4] in market_tree.NODES:
                    path = labels[4]
                labels = market_tree.labels(path)
            if state not in ('approved', 'changes', 'rejected'):
                raise ValueError('invalid_state')
            signature, thumbnail, tokens, card_photo = '', None, set(), None
            if state == 'approved':
                if row['photo']:
                    with Image.open(io.BytesIO(row['photo'])) as picture:
                        picture.thumbnail((480, 480))
                        buffer = io.BytesIO()
                        picture.save(buffer, format='JPEG', quality=80)
                        card_photo = buffer.getvalue()
                tokens = set(words(' '.join((row['title'], row['description'], row['keywords'], *tags))))
                if row['kind'] == 'product':
                    tokens.update(words(' '.join(market_tree.terms(path))))
                    signature, thumbnail = photo_signature(row['photo'])
                    tokens.update(image_bands(signature))
        except Exception as exc:
            # No provider content, submitted text, or contact details in operational logs.
            print('LISTING REVIEW retry', type(exc).__name__, flush=True)
            delay = min(3600, 12 * 2 ** min(row['attempts'], 9))
            with closing(self.connect()) as db, db:
                db.execute("UPDATE listings SET lease='',due=? WHERE id=? AND lease=? AND state='queued'",
                           (int(time.time())+delay, key, lease))
            return True
        with closing(self.connect()) as db, db:
            updated = db.execute("""UPDATE listings SET published=CASE WHEN ?='approved' AND published=0 THEN unixepoch() ELSE published END,
                    expires_at=CASE WHEN ?='approved' AND expires_at=0 THEN unixepoch()+? ELSE expires_at END,
                    state=?,reason=?,lease='',signature=?,thumbnail=?,areas=?,
                    section_en=?,section_ar=?,category_en=?,category_ar=?,market_path=?,card_photo=?,
                    photo=CASE WHEN ?='approved' THEN photo ELSE NULL END
                    WHERE id=? AND state='queued' AND lease=?""",
                                 (state, state, 30*DAY, state, reason, signature, thumbnail, '|'.join(areas), *labels, path, card_photo, state, key, lease))
            if updated.rowcount and state != 'approved':
                db.execute('DELETE FROM listing_photos WHERE listing=?', (key,))
            if updated.rowcount and state == 'approved':
                db.executemany('INSERT OR IGNORE INTO listing_copy(listing,lang) VALUES(?,?)',
                               [(key,'en'),(key,'ar')])
            if updated.rowcount and tokens:
                db.executemany('INSERT INTO terms VALUES(?,?,?,?)',
                               ((row['kind'], row['country'], term, key) for term in tokens))
        return True

    def translate_next(self, translator):
        # Claim at most two languages for one approved ad. Do not hold a write lock
        # while translating or delay publication, reviews, or phone verification.
        now = int(time.time())
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            ad = db.execute("""SELECT l.id,l.kind,l.title,l.description,l.area
                FROM listing_copy c JOIN listings l ON l.id=c.listing
                WHERE c.pending=1 AND c.due<=? AND l.state='approved'
                ORDER BY c.due,c.listing LIMIT 1""", (now,)).fetchone()
            if not ad:
                return False
            key = ad['id']
            languages = [r[0] for r in db.execute("""SELECT lang FROM listing_copy
                WHERE listing=? AND pending=1 AND due<=? ORDER BY lang='en' DESC, due LIMIT 2""", (key,now))]
            db.executemany("""UPDATE listing_copy SET due=?, attempts=attempts+1
                WHERE listing=? AND lang=?""", [(now+120,key,lang) for lang in languages])
        try:
            copies = translator(ad, languages)
        except Exception as exc:
            print('LISTING TRANSLATION unavailable', type(exc).__name__, flush=True)
            copies = {}
        with closing(self.connect()) as db, db:
            for lang in languages:
                data = copies.get(lang) if isinstance(copies, dict) else None
                try:
                    if not isinstance(data, dict):
                        raise ValueError()
                    values = [field(data, name, 1, limit) if ad[name] else ''
                              for name,limit in [('title',200),('description',800),('area',160)]]
                except (HTTPException,ValueError):
                    db.execute("""UPDATE listing_copy SET due=?+CASE WHEN attempts<3 THEN 45
                        WHEN attempts<6 THEN 3600 ELSE 86400 END WHERE listing=? AND lang=? AND pending=1""",
                        (int(time.time()),key,lang))
                    continue
                db.execute("""UPDATE listing_copy SET title=?,description=?,area=?,pending=0
                    WHERE listing=? AND lang=? AND pending=1 AND EXISTS
                    (SELECT 1 FROM listings WHERE id=? AND state='approved' AND title=? AND description=? AND area=?)""",
                    (*values,key,lang,key,ad['title'],ad['description'],ad['area']))
        return True

    def localized(self, items, lang, *, cards=False, missing_cards=None):
        """Use the requested language first, keeping English as a separate fallback."""
        if not items or lang not in LISTING_LANGUAGES:
            return False
        ids = [ad['id'] for ad in items]
        marks = ','.join('?' for _ in ids)
        with closing(self.connect()) as db, db:
            copies = {(r['listing'],r['lang']):r for r in db.execute(f"""
                SELECT c.* FROM listing_copy c JOIN listings l ON l.id=c.listing
                WHERE l.state='approved' AND c.listing IN ({marks}) AND c.lang IN (?, 'en')""", (*ids,lang))}
            missing = [(lang,key) for key in ids if (key,lang) not in copies]
            # Browsing the free market only reads existing translations.
            if missing and not cards:
                db.executemany("""INSERT OR IGNORE INTO listing_copy(lang,listing)
                    SELECT ?,id FROM listings WHERE id=? AND state='approved'""", missing)
            # A detail page should not have to wait behind a full page of cards.
            if not cards and any((key,lang) not in copies or copies[key,lang]['due']==0
                                 and copies[key,lang]['pending'] for key in ids):
                db.executemany("""UPDATE listing_copy SET due=-1 WHERE listing=? AND lang IN (?, 'en')
                    AND pending=1 AND due=0""", [(key,lang) for key in ids])
        pending = False
        for ad in items:
            local = copies.get((ad['id'],lang))
            english = copies.get((ad['id'],'en'))
            pending |= any(not row or row['pending']==1 for row in (local,english))
            if missing_cards is not None and not (local and local['title']):
                missing_cards.append(ad)
                continue
            primary = local if local and local['title'] else english
            if primary and primary['title']:
                for name in ('title','area') if cards else ('title','description','area'):
                    ad[name] = primary[name]
            if lang!='en' and english and english['title']:
                extra = {k:english[k] for k in (('title',) if cards else ('title','description'))
                         if english[k] and english[k].casefold()!=ad[k].casefold()}
                if extra:
                    ad['english'] = extra
        return pending and not cards

    def classify_missing(self, classifier):
        # Claim a small batch, release the transaction before the external call,
        # and never change the publication state or re-publish a removed offer.
        with closing(self.connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            rows = db.execute("""SELECT id,kind,title,description FROM listings
                WHERE state='approved' AND (expires_at=0 OR expires_at>unixepoch()) AND classification_attempts<3
                AND ((kind='product' AND market_path='') OR (kind='service' AND section_en=''))
                ORDER BY classification_attempts,created DESC LIMIT 8""").fetchall()
            if not rows:
                return False
            db.executemany("""UPDATE listings SET classification_attempts=classification_attempts+1
                            WHERE id=?""", [(row['id'],) for row in rows])
        try:
            labels = classifier(rows)
        except Exception as exc:
            print('LISTING CATEGORY unavailable', type(exc).__name__, flush=True)
            return True
        with closing(self.connect()) as db, db:
            for i, row in enumerate(rows):
                if row['kind']=='product':
                    if len(labels.get(i) or ())==5:
                        self.assign_market(db, row['id'], labels[i][4])
                elif labels.get(i):
                    db.execute("""UPDATE listings SET section_en=?,section_ar=?,category_en=?,category_ar=?
                                  WHERE id=? AND state='approved' AND section_en=''""",
                               (*labels[i], row['id']))
        return True

    def browse(self, country, query='', section='', category='', cursor='', *, photo_products=False, alternate='', branch=''):
        # Public card projection excludes contact data, moderation history and image bytes.
        where = ["l.country=?", "l.state='approved'", "(l.expires_at=0 OR l.expires_at>unixepoch())"]
        args = [country.lower()]
        # Apply the feed restriction before pagination so services cannot bury products.
        if photo_products:
            where.extend(["l.kind='product'", "length(l.photo)>0"])
        # Older app versions sent only the store query on a category tap.
        # Match a unique default query without dropping typed words or facets.
        if photo_products and not branch and not alternate and query:
            matches = market_tree.BY_QUERY.get(query.casefold(), ())
            if len(matches)==1:
                # Include text matches for free-form searches on older devices.
                legacy = matches[0]
            else:
                legacy = ''
        else:
            legacy = ''
        if branch:
            if branch not in market_tree.NODES:
                raise HTTPException(422, 'branch')
            # Whole path components only. The value is validated and parameterized.
            where.append("l.kind='product' AND (l.market_path=? OR l.market_path GLOB ?)")
            args.extend((branch, branch+'.*'))
        if cursor:
            match = re.fullmatch(r'(\d{1,12})-([0-9a-f]{32})', cursor)
            if not match:
                raise HTTPException(422, 'cursor')
            where.append('(l.created,l.id)<(?,?)')
            args.extend([int(match[1]), match[2]])
        if section:
            where.append('department=? COLLATE NOCASE')
            args.append(section)
        if category:
            where.append('category_en=? COLLATE NOCASE')
            args.append(category)
        # Match all terms of either phrase within the same country, state and cursor.
        match_term = """(EXISTS (SELECT 1 FROM terms t WHERE t.listing=l.id AND instr(t.term,?)=1)
                          OR instr(lower(l.title||' '||l.area||' '||l.areas||' '||department||' '||
                             department_ar||' '||l.category_en||' '||l.category_ar),?)>0)"""
        phrases = []
        for phrase in dict.fromkeys((query, alternate)):
            if not phrase.strip():
                continue
            tokens = words(phrase)[:8] or [phrase.strip().casefold().translate(DIGITS)[:64]]
            phrases.append('(' + ' AND '.join([match_term]*len(tokens)) + ')')
            for token in tokens:
                args.extend([token, token])
        if phrases:
            if legacy:
                phrases.append('(l.market_path=? OR l.market_path GLOB ?)')
                args.extend((legacy,legacy+'.*'))
            where.append('(' + ' OR '.join(phrases) + ')')
        columns = """coalesce(nullif(section_en,''),case kind when 'product' then 'Products' else 'Services' end) department,
                     coalesce(nullif(section_ar,''),case kind when 'product' then 'منتجات' else 'خدمات' end) department_ar"""
        with closing(self.connect()) as db:
            db.execute('BEGIN')
            groups = [] if cursor else [dict(r) for r in db.execute(f"""
                SELECT {columns}, category_en,category_ar,count(*) n FROM listings
                WHERE country=? AND state='approved' AND (expires_at=0 OR expires_at>unixepoch())
                GROUP BY department COLLATE NOCASE,category_en COLLATE NOCASE
                ORDER BY n DESC,department,category_en""", (args[0],))]
            rows = db.execute(f"""SELECT l.id,l.kind,l.title,l.price,l.currency,l.area,l.created,
                      coalesce(nullif(l.published,0),l.created) published,l.offer_until,l.expires_at,
                      photo IS NOT NULL AS has_photo,{columns},category_en,category_ar,market_path
                      FROM listings l WHERE {' AND '.join(where)}
                      ORDER BY l.created DESC,l.id DESC LIMIT 25""", args).fetchall()
        next_page = f"{rows[23]['created']}-{rows[23]['id']}" if len(rows)>24 else ''
        return {'items':[dict(r) for r in rows[:24]], 'groups':groups, 'next':next_page}

    def public(self, key, photo=False, position=0, small=False, *, viewer=None):
        with closing(self.connect()) as db:
            if photo and position:
                row = db.execute("""SELECT p.photo FROM listing_photos p JOIN listings l ON l.id=p.listing
                                    WHERE l.id=? AND l.state='approved' AND (l.expires_at=0 OR l.expires_at>unixepoch()) AND p.position=?""", (key, position)).fetchone()
            else:
                fields = PUBLIC_FIELDS + ', owner AS rating_owner, (SELECT count(*) FROM listing_photos WHERE listing=listings.id) extra_count'
                if photo:
                    fields = 'coalesce(card_photo,photo) AS photo' if small else 'photo'
                # Only return a comparison, never the seller's account identifier.
                params = (key,)
                if viewer and not photo:
                    fields += ', owner=? AS own'
                    params = (viewer, key)
                row = db.execute(f"SELECT {fields} FROM listings WHERE id=? AND state='approved' AND (expires_at=0 OR expires_at>unixepoch())", params).fetchone()
            if not row or photo and not row['photo']:
                raise HTTPException(404, 'missing')
            if photo:
                return row['photo']
            ad = dict(row)
            ad['seller_rating'] = findzia_messages.seller_summary(db, ad.pop('rating_owner'))
            return ad

    def find(self, kind, country, query, *, area='', country_name='', photo=None):
        if not self.ready:
            return []
        try:
            if photo:
                with closing(self.connect()) as db:
                    has_photos = db.execute("SELECT 1 FROM terms WHERE kind=? AND country=? AND term LIKE '@%' LIMIT 1",
                                            (kind, country.lower())).fetchone()
                if not has_photos:
                    return []
            signature, thumb = photo_signature(photo) if photo else ('', b'')
            terms = image_bands(signature) if photo else words(query)[:24]
            if not terms:
                return []
            marks = ','.join('?' for _ in terms)
            # Rank/filter indexed candidates; image bytes never enter a text query.
            with closing(self.connect()) as db:
                rows = db.execute(f"""SELECT l.id,l.kind,l.country,l.title,l.description,l.area,l.price,l.currency,
                    CASE WHEN l.allow_call OR l.whatsapp THEN l.phone ELSE '' END AS phone,
                    l.allow_call,l.whatsapp,l.areas,l.signature,l.thumbnail,count(*) AS hits FROM terms t
                    JOIN listings l ON l.id=t.listing WHERE t.kind=? AND t.country=? AND t.term IN ({marks})
                    AND l.state='approved' AND (l.expires_at=0 OR l.expires_at>unixepoch()) GROUP BY l.id ORDER BY hits DESC,l.created DESC LIMIT 100""",
                                  (kind, country.lower(), *terms)).fetchall()
            matches = []
            search_area = set(words(area))
            whole_country = set(words(country_name)) | {country.lower()}
            if country.lower() in {'kw','sa','ae','qa','bh','om'}:
                whole_country.update(words({'kw':'الكويت','sa':'المملكة العربية السعودية','ae':'الإمارات العربية المتحدة','qa':'قطر','bh':'البحرين','om':'عمان'}[country.lower()]))
            local_area = search_area - whole_country
            for row in rows:
                if photo:
                    distance = (int(signature, 16) ^ int(row['signature'], 16)).bit_count()
                    difference = sum(abs(a-b) for a,b in zip(thumb, row['thumbnail'])) / len(thumb)
                    if distance > 4 or difference > 13:
                        continue
                    score = 200 - distance * 10 - difference
                else:
                    if row['hits'] < (len(terms) if len(terms) <= 3 else (2 * len(terms) + 2) // 3):
                        continue
                    score = row['hits'] * 10 + len(set(terms).intersection(words(row['title'])))
                    if kind == 'service' and local_area and not local_area.intersection(words(row['area'] + ' ' + row['areas'])):
                        continue
                matches.append((score, dict(row)))
            return [row for _, row in sorted(matches, key=lambda match: -match[0])[:12]]
        except (sqlite3.Error, ValueError, OSError, Image.DecompressionBombError):
            return []


def product_card(row, lang):
    url, photo = PUBLIC + row['id'], f"{API}/{row['id']}/photo"
    return dict(listing_id=row['id'], title=row['title'], url=url, image=photo, thumbnail=photo, image_candidates=[photo],
                store='إعلان Findzia' if lang == 'ar' else 'Findzia listing', source='findzia_listing',
                market='local', market_scope='local', result_group='local', match_type='similar',
                country=row['country'].upper(), currency=row['currency'],
                price=f"{row['price']} {row['currency']}", price_amount=float(row['price']),
                price_kind='exact', price_source='advertiser', card_description=row['description'],
                card_brief={'title':row['title'], 'description':row['description']}, in_stock=True)


def service_card(row):
    url = PUBLIC + row['id']
    phone = row['phone'] if row['allow_call'] else ''
    return dict(title=row['title'], category=row['description'], address=row['area'], phone=phone,
                tel='tel:'+phone if phone else '', website=url, link=url, source='findzia_listing', rating=None, reviews=None,
                whatsapp='https://wa.me/'+row['phone'][1:] if row['whatsapp'] else '', whatsapp_source=url)


async def read_body(request):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > 2_020_000:
            raise HTTPException(413, 'photo')
        raw.extend(chunk)
    try:
        data = json.loads(raw)
        if not isinstance(data, dict):
            raise ValueError()
        return data
    except (ValueError, TypeError, RecursionError):
        raise HTTPException(422, 'invalid') from None


def install_listings(app, currencies, decimals, moderator, path=None, *, writer=None, service_writer=None, sender=None, otp_secret=None, classifier=None, translator=None, catalog=None):
    currencies = {code.lower(): currency for code, currency in SITE_MARKETS.items() if code.upper() != 'CN' and code.lower() in currencies}
    accounts = getattr(app.state, 'findzia_accounts', None)
    parent = Path(getattr(accounts, 'db_path', '') or '/data/accounts.sqlite3').parent
    store = Listings(path or os.getenv('FINDZIA_LISTINGS_DB') or str(parent/'findzia-listings.sqlite3'))
    wake = asyncio.Event()
    translate_wake = asyncio.Event()
    worker = phone_worker = translation_worker = None
    sender = sender if sender is not None else VonagePhone()
    firebase = FirebasePhone() if isinstance(sender, VonagePhone) else None
    checks = PhoneChecks(store.connect, sender, otp_secret, firebase=firebase)
    draft_slots = asyncio.Semaphore(3)

    async def refresh_sender():
        last = None
        while True:
            await asyncio.to_thread(sender.refresh)
            status = sender.state
            if status != last:
                print('LISTING SMS', status, flush=True)
                last = status
            await asyncio.sleep(3600 if sender.ready else 180)


    async def translations():
        while True:
            translate_wake.clear()
            try:
                if store.ready and await asyncio.to_thread(store.translate_next, translator):
                    await asyncio.sleep(0.3)
                    continue
            except (sqlite3.Error, OSError) as exc:
                print('LISTING TRANSLATION storage', type(exc).__name__, flush=True)
            try:
                await asyncio.wait_for(translate_wake.wait(), 15)
            except asyncio.TimeoutError:
                pass

    async def localize(items, lang, cards=False):
        if not translator or not lang:
            return False
        pending = await asyncio.to_thread(store.localized, items, lang, cards=cards)
        if pending:
            translate_wake.set()
        return pending

    async def work():
        next_cleanup = next_classification = 0
        while True:
            try:
                if not store.ready:
                    await asyncio.to_thread(store.initialize)
                    translate_wake.set()
                if time.monotonic() >= next_cleanup:
                    await asyncio.to_thread(store.clean_old)
                    next_cleanup = time.monotonic() + DAY
                if await asyncio.to_thread(store.review_one, moderator):
                    translate_wake.set()
                    continue
                if classifier and time.monotonic() >= next_classification:
                    processed = await asyncio.to_thread(store.classify_missing, classifier)
                    next_classification = time.monotonic() + (120 if processed else 3600)
            except (sqlite3.Error, OSError) as exc:
                print('LISTING STORAGE unavailable', type(exc).__name__, flush=True)
            try:
                await asyncio.wait_for(wake.wait(), 8)
            except asyncio.TimeoutError:
                pass
            wake.clear()

    @app.on_event('startup')
    async def start():
        nonlocal worker, phone_worker, translation_worker
        worker = asyncio.create_task(work())
        if translator:
            translation_worker = asyncio.create_task(translations())
        if isinstance(sender, TwilioVerify):
            phone_worker = asyncio.create_task(refresh_sender())

    @app.on_event('shutdown')
    async def stop():
        tasks = [task for task in (worker, phone_worker, translation_worker) if task]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    async def account(request, mutate=False):
        if accounts is None or not store.ready:
            raise HTTPException(503, 'unavailable')
        if mutate and request.headers.get('origin') not in accounts.origins:
            raise HTTPException(403, 'origin')
        return await asyncio.to_thread(accounts.member, accounts.token(request))

    async def owner(request, mutate=False):
        return (await account(request, mutate))['id']

    def reply(data, code=200):
        return JSONResponse(data, status_code=code, headers={'Cache-Control':'no-store'})

    findzia_messages.install(app,store,owner,reply)
    market_language = findzia_discover.install(app,store,currencies,reply,catalog)

    @app.post('/api/listings/bulk/submit')
    @app.post('/api/listings/gallery')
    @app.post('/api/listings')
    async def submit(request: Request):
        member = await account(request, True)
        data = await read_body(request)
        ad = await asyncio.to_thread(prepare, data, currencies, decimals)
        ad.update(seller_contacts(data, member))
        result = await asyncio.to_thread(store.submit, member['id'], ad,
                                         bulk=request.url.path.endswith('/bulk/submit'),ig_key=data.get('ig_key',''))
        wake.set()
        return reply(result, 202 if result['state'] == 'queued' else 200)

    @app.get('/api/listings/markets')
    async def markets():
        return {'markets': {k.upper(): v for k, v in currencies.items() if v}}

    def phone_input(data):
        country = data.get('country')
        if not isinstance(country, str) or country.lower() not in currencies:
            raise HTTPException(422, 'market')
        return contact_number(data.get('phone'), country, markets=currencies)

    def batch_contact(data):
        if not number_free(data):
            return phone_input(data)
        if str(data.get('country')).lower() not in currencies:
            raise HTTPException(422, 'market')
        return ''

    findzia_bulk.install(app,store,account,read_body,batch_contact,reply)

    def login_available():
        return bool(firebase and (firebase.ready or sender.ready) and store.ready and getattr(accounts,'available',False))

    async def login_input(request):
        if not login_available():
            raise HTTPException(503, 'otp_unavailable')
        accounts.allow_request(request)
        if request.headers.get('authorization'):
            raise HTTPException(409, 'session_changed')
        data = await accounts.body(request)
        phone = phone_input(data)
        # A temporary challenge namespace, never an authenticated account.
        return data, phone, 'sms-login:'+hashlib.sha256(phone.encode()).hexdigest()

    @app.get('/api/listings/phone/channel')
    async def phone_channel():
        data = {'channel':'sms', 'available':sender.ready, 'countries':[code.upper() for code in currencies]}
        if isinstance(sender, VonagePhone):
            data['provider'] = 'firebase' if firebase.ready else 'vonage'
            data['available'] = firebase.ready or sender.ready
            data['fallback'] = 'vonage' if firebase.ready and sender.ready else None
            data['routing_version'] = 2
            if firebase.ready:
                data['firebase'] = firebase.web_config()
            data['phone_login'] = login_available()
        elif isinstance(sender, FirebasePhone):
            data['provider'] = 'firebase'
            data['browser_delivery'] = True
            if sender.ready:
                data['firebase'] = sender.web_config()
        return reply(data)

    @app.post('/api/listings/phone/login/request')
    async def request_login_code(request: Request):
        data, phone, pending = await login_input(request)
        peer = request.client.host if request.client else 'unknown'
        return await send_code(pending, phone, data, hashlib.sha256(peer.encode()).hexdigest())

    @app.post('/api/listings/phone/login/confirm')
    async def confirm_login_code(request: Request):
        data, phone, pending = await login_input(request)
        return reply(await asyncio.to_thread(checks.confirm, pending, phone, data.get('challenge'),
                                             data.get('code'), login=accounts.login_verified_phone))

    @app.post('/api/listings/phone/request')
    async def request_phone_code(request: Request):
        member = await account(request, True)
        data = await read_body(request)
        return await send_code(member['id'], phone_input(data), data)

    async def send_code(uid, phone, data, login_peer=''):
        notice = LOGIN_CONSENT if login_peer else getattr(sender, 'consent_notice', SMS_CONSENT)
        routed = firebase is not None and data.get('sms_consent') == (ROUTED_LOGIN if login_peer else ROUTED_SMS)
        if not routed and data.get('sms_consent') != notice:
            raise HTTPException(422, 'otp_consent')
        try:
            return reply(await asyncio.to_thread(checks.request, uid, phone, data.get('language'),
                                                 data.get('captcha'), data.get('browser_delivery') is True, login_peer=login_peer,
                                                 routed=routed, ios_delivery=data.get('ios_delivery') is True))
        except HTTPException as exc:
            delay = (exc.headers or {}).get('Retry-After')
            if delay is None:
                raise
            return reply({'detail':exc.detail, 'retry_after':int(delay)}, exc.status_code)

    @app.post('/api/listings/phone/ios/start')
    @app.post('/api/listings/phone/ios/finish')
    async def ios_sms(request: Request):
        if not login_available():
            raise HTTPException(503,'otp_unavailable')
        accounts.allow_request(request)
        data = await accounts.body(request)
        finish = request.url.path.endswith('/finish')
        result = await asyncio.to_thread(checks.ios_step,data,finish=finish)
        return reply({'sent':True} if finish else result)

    @app.post('/api/listings/phone/login/delivery')
    @app.post('/api/listings/phone/delivery')
    async def finish_delivery(request: Request):
        login = request.url.path.endswith('/login/delivery')
        if login:
            data, phone, uid = await login_input(request)
        else:
            uid = await owner(request, True)
            data = await read_body(request)
            phone = phone_input(data)
        try:
            return reply(await asyncio.to_thread(checks.delivery, uid, phone, data, login=login))
        except HTTPException as exc:
            delay = (exc.headers or {}).get('Retry-After')
            if delay is None:
                raise
            return reply({'detail':exc.detail, 'retry_after':int(delay)}, exc.status_code)

    @app.post('/api/listings/phone/delivery-failed')
    async def phone_delivery_failed(request: Request):
        member = await owner(request, True)
        data = await read_body(request)
        await asyncio.to_thread(checks.browser_failure, member, data.get('challenge'), data.get('reason'), data.get('stage'))
        return reply({'received':True})

    @app.post('/api/listings/phone/confirm')
    async def confirm_phone_code(request: Request):
        member = await account(request, True)
        data = await read_body(request)
        phone = phone_input(data)
        return reply(await asyncio.to_thread(checks.confirm, member['id'], phone, data.get('challenge'),
                                             data.get('code'), data.get('verification_id')))

    @app.post('/api/listings/product-draft')
    @app.post('/api/listings/service-draft')
    async def photo_draft(request: Request):
        service = request.url.path.endswith('/service-draft')
        suggest = service_writer if service else writer
        if request.headers.get('authorization'):
            member = await owner(request, True)
        else:
            if accounts is None or not store.ready:
                raise HTTPException(503, 'unavailable')
            if request.headers.get('origin') not in accounts.origins:
                raise HTTPException(403, 'origin')
            peer = request.client.host if request.client else 'unknown'
            member = 'guest-draft:' + hashlib.sha256(peer.encode()).hexdigest()
        if suggest is None or draft_slots.locked():
            raise HTTPException(503, 'draft_unavailable')
        data = await read_body(request)
        language = data.get('language')
        if not isinstance(language, str) or language not in LISTING_LANGUAGES:
            language = 'en'
        if draft_slots.locked():
            raise HTTPException(503, 'draft_unavailable')
        async with draft_slots:
            try:
                image = await asyncio.to_thread(normalize_photo, data.get('photo'))
            except ValueError:
                raise HTTPException(422, 'photo') from None
            batch_phone=batch_contact(data) if data.get('bulk') is True and not service else None
            await asyncio.to_thread(store.use_draft, member, batch_phone)
            try:
                options = {}
                if batch_phone is not None and isinstance(data.get('instagram_hint'), str):
                    options['instagram_hint'] = data['instagram_hint'] if data['instagram_hint'] in market_tree.NODES else ''
                result = await asyncio.to_thread(suggest, image, language, **options)
                if not result:
                    return reply({'suggestion':None})
                description = field(result, 'description', 2, 300)
                if service:
                    return reply({'suggestion':{'description':description}})
                title = field(result, 'title', 2, 90)
                keywords = search_keywords({'keywords': ', '.join(result.get('keywords', []))})
                suggestion = {'title':title,'description':description,'keywords':keywords}
                path = result.get('market_path')
                if path in market_tree.NODES:
                    suggestion.update(market_path=path, **dict(zip(LABELS,market_tree.labels(path))))
                return reply({'suggestion':suggestion})
            except Exception:
                raise HTTPException(503, 'draft_unavailable') from None

    @app.get('/api/listings/{key}/edit')
    async def editable_listing(key: str, request: Request):
        return reply(await asyncio.to_thread(store.edit_data, await owner(request), key, encoded=True))

    @app.post('/api/listings/{key}/edit')
    async def edit_listing(key: str, request: Request):
        member = await account(request, True)
        data = await read_body(request)
        originals = await asyncio.to_thread(store.edit_data, member['id'], key)
        ad = await asyncio.to_thread(prepare, data, currencies, decimals, originals)
        ad.update(seller_contacts(data, member))
        result = await asyncio.to_thread(store.submit, member['id'], ad, edit_id=key, revision=data.get('revision'))
        wake.set()
        return reply(result, 202)

    @app.get('/api/listings/{key}/draft')
    async def draft(key: str, request: Request):
        return reply(await asyncio.to_thread(store.owned, await owner(request), key, True))

    @app.get('/api/listings/{key}/status')
    async def status(key: str, request: Request):
        return reply(await asyncio.to_thread(store.owned, await owner(request), key))

    @app.get('/api/listings/mine')
    async def mine(request: Request):
        return reply({'items': await asyncio.to_thread(store.mine, await owner(request))})

    @app.post('/api/listings/{key}/contacts')
    async def update_contacts(key: str, request: Request):
        member = await account(request, True)
        data = await read_body(request)
        if type(data.get('whatsapp')) is not bool or not {'seller_email','seller_name'} <= data.keys():
            raise HTTPException(422, 'invalid')
        contacts = seller_contacts(data, member)
        result = await asyncio.to_thread(store.update_contacts, member['id'], key, data['whatsapp'], **contacts)
        if result['state'] == 'queued':
            wake.set()
        return reply(result)

    @app.post('/api/listings/{key}/withdraw')
    async def withdraw(key: str, request: Request):
        await asyncio.to_thread(store.withdraw, await owner(request, True), key)
        return reply({'ok': True})

    @app.get('/api/listings/browse')
    async def browse(country: str, q: str='', section: str='', category: str='', cursor: str='', lang: str='', photo_products: bool=False,
                     alternate: str='', target: str='', branch: str=''):
        if not store.ready:
            raise HTTPException(503, 'unavailable')
        if country.lower() not in currencies or max(len(q),len(alternate))>100 or max(len(section),len(category),len(cursor))>48:
            raise HTTPException(422, 'market')
        page = await asyncio.to_thread(store.browse, country, q, section, category, cursor,
                                      photo_products=photo_products, alternate=alternate if q.strip() else '', branch=branch)
        if target:
            # Prefer an approved translation, without scheduling background jobs on browse.
            language = target.lower().split('-')[0]
            missing = []
            if language in LISTING_LANGUAGES:
                await asyncio.to_thread(store.localized, page['items'], language,
                                        cards=True, missing_cards=missing)
            else:
                missing = page['items']
            await market_language.titles(missing, target)
            for item in page['items']:
                item.pop('english', None)
        elif await localize(page['items'], lang, cards=True):
            page['translating'] = True
        return reply(page)

    @app.get('/api/listings/{key}')
    async def detail(key: str, request: Request, lang: str=''):
        if not store.ready:
            raise HTTPException(503, 'unavailable')
        viewer = None
        if request.headers.get('authorization'):
            try:
                viewer = await owner(request)
            except HTTPException as exc:
                if exc.status_code not in (401, 403):
                    raise
        ad = await asyncio.to_thread(store.public, key, viewer=viewer)
        if await localize([ad], lang):
            ad['translating'] = True
        return reply(ad)

    @app.get('/api/listings/{key}/photo')
    async def photo(key: str, position: int=0, small: bool=False):
        if not store.ready:
            raise HTTPException(503, 'unavailable')
        return Response(await asyncio.to_thread(store.public, key, True, position, small), media_type='image/jpeg',
                        headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})

    from findzia_free_shopping import install_free_shopping
    install_free_shopping(app, store, currencies)
    if accounts is not None:
        from findzia_insights import install_insights
        install_insights(app, accounts, store)
    app.state.findzia_listings = store
    return store
