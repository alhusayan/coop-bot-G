"""Licensed merchant feed index. Search reads SQLite only; no paid API or remote fallback.
Importer is an operator-only CLI; no public import, fetch or write endpoint.
"""
import argparse
import csv
from contextlib import closing
from decimal import Decimal, InvalidOperation
import hashlib
from pathlib import Path
import re
import sqlite3
import time
import unicodedata
from urllib.parse import urlsplit

MARKETS = dict(KW='KWD', SA='SAR', AE='AED', QA='QAR', BH='BHD', OM='OMR', US='USD', GB='GBP', DE='EUR', FR='EUR', IT='EUR', ES='EUR', NL='EUR', CA='CAD', AU='AUD', JP='JPY', KR='KRW', IN='INR', TR='TRY', SG='SGD', EG='EGP', BR='BRL', MX='MXN')
MAX_ROWS = 100000
PARTNER_FEEDS = ('temu','shein','aliexpress','etsy')
PARTNER_PARAMS = '(' + ','.join('?' for _ in PARTNER_FEEDS) + ')'
STOP = set('a an the buy find for with in and new used shop shopping please ابي ابحث عن في من شراء جديد مستعمل'.split())
ALIASES = {**dict.fromkeys(('sofa','sofas','couch','couches','كنب','كنبه','اريكه'), 'sofa'), **dict.fromkeys(('chair','chairs','كرسي','كراسي'), 'chair'), **dict.fromkeys(('phone','phones','جوال','موبايل','هاتف','هواتف'), 'phone'), **dict.fromkeys(('laptop','laptops','لابتوب'), 'laptop'), **dict.fromkeys(('iphone','ايفون'), 'iphone'), **dict.fromkeys(('watch','watches','ساعه','ساعات'), 'watch'), **dict.fromkeys(('table','tables','طاوله','طاولات'), 'table'), **dict.fromkeys(('shoe','shoes','حذاء','احذيه'), 'shoe'), **dict.fromkeys(('bag','bags','شنطه','حقيبه'), 'bag'), **dict.fromkeys(('blue','ازرق','زرقاء'), 'blue'), **dict.fromkeys(('black','اسود','سوداء'), 'black'), **dict.fromkeys(('white','ابيض','بيضاء'), 'white'), **dict.fromkeys(('brown','بني','بنيه'), 'brown'), **dict.fromkeys(('red','احمر','حمراء'), 'red')}


def clean(value, limit):
    return ' '.join(str(value or '').split())[:limit]


def tokens(value):
    text = unicodedata.normalize('NFKD', str(value or '').casefold()).translate(str.maketrans('أإآىةـ','ااايه '))
    text = ''.join(c for c in text if unicodedata.category(c) != 'Mn')
    words = re.findall(r'[^\W_]+', text)
    out = []
    for word in words:
        if word.startswith('ال') and len(word) > 3:
            word = word[2:]
        if word not in STOP and 1 <= len(word) <= 64:
            out.append(ALIASES.get(word, word))
    return list(dict.fromkeys(out))


def https_url(value):
    if not isinstance(value, str) or len(value) > 2000 or any(c.isspace() or ord(c) < 32 for c in value) or '\\' in value:
        return ''
    try:
        u = urlsplit(value)
        if u.scheme != 'https' or not u.hostname or u.username is not None or u.password is not None or u.port not in (None,443):
            return ''
        if '.' not in u.hostname or u.hostname.endswith(('.local','.internal','.localhost')) or re.fullmatch(r'[\d.]+', u.hostname) or ':' in u.hostname:
            return ''
        return value
    except ValueError:
        return ''


def normalize(row, source, market, merchant, now, expires):
    def field(*names):
        return next((row[n] for n in names if row.get(n)), '')
    if source == 'etsy':
        # Approved exports only. Use the direct listing ID for both deduplication
        # and checkout. Do not send shoppers to arbitrary redirects or trackers.
        url = urlsplit(https_url(field('link','listing_url','product_url','merchant_deep_link','url')))
        match = re.fullmatch(r'/listing/([1-9][0-9]{0,19})(?:/[^/]*)?/?', url.path)
        if (url.hostname not in ('etsy.com','www.etsy.com') or not match
                or not row.get('ship_to_country') or row.get('affiliate_url')
                or (field('listing_id') and field('listing_id') != match[1])):
            return None
        merchant = 'Etsy'
        row = dict(row, id=match[1], affiliate_url='https://www.etsy.com/listing/'+match[1])
    if source == 'aliexpress':
        # Only explicitly destination-scoped, licensed affiliate exports.
        if not row.get('ship_to_country') or not field('promotion_link','affiliate_url'):
            return None
        key = field('product_id','id')
        if not re.fullmatch(r'[0-9]{1,24}', key):
            return None
        if row.get('target_sale_price'):
            price, currency = row['target_sale_price'], field('target_sale_price_currency')
        elif row.get('sale_price'):
            price, currency = row['sale_price'], field('sale_price_currency')
        else:
            price, currency = field('price'), field('currency')
        if not price or not re.fullmatch(r'[A-Za-z]{3}', currency):
            return None
        row = dict(row, id=key, title=field('product_title','title'),
                   affiliate_url=field('promotion_link','affiliate_url'),
                   image_link=field('product_main_image_url','image_link'),
                   price=price, currency=currency)
        merchant = 'AliExpress'
    key = clean(field('id','product_id','merchant_product_id','aw_product_id'), 200)
    title = clean(field('title','product_name','name'), 300)
    seller = clean(merchant or field('merchant','merchant_name','advertiser_name'), 100)
    link = https_url(field('affiliate_url','aw_deep_link','link','merchant_deep_link','product_url'))
    image = https_url(field('image_link','merchant_image_url','aw_image_url','image_url','image'))
    availability = clean(field('availability','in_stock','stock_status'), 60).lower().replace(' ','_')
    if availability not in ('','in_stock','instock','available','1','yes','true'):
        return None
    price_text = clean(field('price','search_price','store_price'), 80)
    parts = price_text.split()
    currency = clean(field('currency','currency_code') or (parts[1] if len(parts)==2 else ''), 3).upper()
    # Partner feeds may quote USD for a specific destination. Never infer
    # destination from currency or copy the same inventory into other markets.
    if (currency != MARKETS[market] and not (source in PARTNER_FEEDS and currency == 'USD')):
        return None
    if len(parts) not in (1,2) or (len(parts)==2 and parts[1].upper()!=currency):
        return None
    if source in PARTNER_FEEDS:
        host = urlsplit(link).hostname or ''
        domain = source + '.com'
        if not (host == domain or host.endswith('.'+domain) or (source != 'aliexpress' and host == 'www.awin1.com')):
            return None
        if availability == '' or (row.get('ship_to_country') or market).upper() != market:
            return None
    try:
        price = Decimal(parts[0])
        if not price.is_finite() or price <= 0 or price > 100000000 or price.as_tuple().exponent < -3:
            return None
    except (InvalidOperation, ValueError, IndexError):
        return None
    if not key or not title or not seller or not link or not image:
        return None
    brand = clean(field('brand','brand_name'), 120)
    model = clean(field('mpn','model','model_number'), 120)
    gtin = clean(field('gtin','ean','upc'), 32)
    category = clean(field('product_type','category_name','category','merchant_category'), 180)
    terms = ' '.join(tokens(' '.join([title, brand, model, gtin, category])))
    if not terms:
        return None
    item_id = hashlib.sha256(f'{source}\0{market}\0{key}'.encode()).hexdigest()[:32]
    return (item_id, source, market, title, seller, format(price,'f'), currency, link, image, terms, now, expires)


SCHEMA = '''CREATE TABLE IF NOT EXISTS merchant_products(
 id TEXT PRIMARY KEY, source TEXT NOT NULL, market TEXT NOT NULL, title TEXT NOT NULL,
 merchant TEXT NOT NULL, price TEXT NOT NULL, currency TEXT NOT NULL, url TEXT NOT NULL,
 image TEXT NOT NULL, terms TEXT NOT NULL, updated_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS merchant_source ON merchant_products(source,market);
CREATE INDEX IF NOT EXISTS merchant_expiry ON merchant_products(expires_at);
CREATE VIRTUAL TABLE IF NOT EXISTS merchant_fts USING fts5(id UNINDEXED, terms);
'''


def replace_feed(db_path, csv_path, *, source, market, merchant='', ttl_hours, authorized=False, now=None, snapshot_at=None):
    """Replace one licensed source/market atomically; no network; reject empty imports."""
    if not authorized or not re.fullmatch(r'[a-zA-Z0-9_-]{1,60}', source) or market not in MARKETS or not 1 <= ttl_hours <= 48:
        raise ValueError('licensed source, market and 1-48 hour TTL required')
    if source == 'etsy' and (ttl_hours > 6 or snapshot_at is None):
        raise ValueError('Etsy requires a dated export with a maximum six-hour lifetime')
    path = Path(csv_path)
    if path.stat().st_size > 100 * 1024 * 1024:
        raise ValueError('feed too large')
    now = int(time.time() if now is None else now)
    updated = now if snapshot_at is None else int(snapshot_at)
    expires = updated + ttl_hours*3600
    if updated > now or expires <= now:
        raise ValueError('feed snapshot is stale or future-dated')
    rows = {}
    with path.open(encoding='utf-8-sig', newline='') as file:
        for index, row in enumerate(csv.DictReader(file), 1):
            if index > MAX_ROWS:
                raise ValueError('feed row limit exceeded')
            item = normalize(row, source, market, merchant, updated, expires)
            if item:
                rows[item[0]] = item
    if not rows:
        raise ValueError('no valid products; previous feed preserved')
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(db_path, timeout=10)) as db, db:
        db.execute('PRAGMA journal_mode=WAL')
        db.executescript(SCHEMA)
        db.execute('BEGIN IMMEDIATE')
        db.execute('DELETE FROM merchant_fts WHERE id IN (SELECT id FROM merchant_products WHERE source=? AND market=? OR expires_at<=?)', (source,market,now))
        db.execute('DELETE FROM merchant_products WHERE source=? AND market=? OR expires_at<=?', (source,market,now))
        db.executemany('INSERT INTO merchant_products VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', rows.values())
        db.executemany('INSERT INTO merchant_fts(id,terms) VALUES(?,?)', ((r[0],r[9]) for r in rows.values()))
    return len(rows)


def search(db_path, query, country, limit=12, now=None, *, source=None, offset=0, exclude_partners=False):
    market = str(country).upper()
    words = tokens(query)[:12]
    if market not in MARKETS or not words or not Path(db_path).is_file():
        return []
    expression = ' AND '.join('"'+word+'"' for word in words)
    now = int(time.time() if now is None else now)
    try:
        with closing(sqlite3.connect(Path(db_path).resolve().as_uri()+'?mode=ro', uri=True, timeout=1)) as db:
            db.row_factory = sqlite3.Row
            clause, params = '', [expression, market, now]
            if source is not None:
                clause = ' AND p.source=?'
                params.append(source)
            elif exclude_partners:
                clause = ' AND p.source NOT IN ' + PARTNER_PARAMS
                params.extend(PARTNER_FEEDS)
            params.extend((max(1,min(24,int(limit))), max(0,min(MAX_ROWS,int(offset)))))
            rows = db.execute('''SELECT p.id,p.title,p.merchant,p.price,p.currency,p.url,p.image,p.updated_at
 FROM merchant_fts JOIN merchant_products p ON p.id=merchant_fts.id
 WHERE merchant_fts MATCH ? AND p.market=? AND p.expires_at>?''' + clause +
                ' ORDER BY bm25(merchant_fts),p.updated_at DESC,p.id LIMIT ? OFFSET ?', params).fetchall()
            return [dict(row, kind='merchant') for row in rows]
    except (sqlite3.Error, OSError):
        return []


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--db',default='/data/findzia-merchant-catalog.sqlite3')
    p.add_argument('--csv',required=True)
    p.add_argument('--source',required=True)
    p.add_argument('--market',choices=sorted(MARKETS),required=True)
    p.add_argument('--merchant',default='')
    p.add_argument('--ttl-hours',type=int,required=True,help='Use the shorter of provider freshness terms and 48 hours')
    p.add_argument('--snapshot-at',type=int,required=True,help='Verified feed update timestamp in Unix seconds')
    p.add_argument('--authorized',action='store_true',help='Confirm rights to store/display this feed and its images')
    a=p.parse_args()
    print('Imported products:',replace_feed(a.db,a.csv,source=a.source,market=a.market,merchant=a.merchant,ttl_hours=a.ttl_hours,authorized=a.authorized,snapshot_at=a.snapshot_at))
