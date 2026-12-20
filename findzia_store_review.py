"""Marketplace merchant evidence. No merchant scraping or shopper data in feed requests."""
import asyncio
from collections import OrderedDict, defaultdict
from contextlib import closing
from dataclasses import asdict, dataclass
from datetime import date, datetime, timezone
import math
import os
from pathlib import Path
import re
import sqlite3
from statistics import median
import time
from urllib.parse import urlsplit

from fastapi import HTTPException, Request
import httpx
import idna

from findzia_merchant_catalog import https_url

DAY = 86400
# Only these public bulk files can be fetched. No merchant URL, name or query goes out.
# https://cert.pl/en/warning-list/ and https://github.com/hagezi/dns-blocklists (Fake, GPLv3)
FEEDS = {
    'cert': 'https://hole.cert.pl/domains/v2/domains.txt',
    'fake': 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/fake-onlydomains.txt',
}
MAX_BYTES = 12 * 1024 * 1024
REASONS = {'delivery', 'payment', 'counterfeit', 'impersonation', 'returns'}
DOMAIN = re.compile(r'(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}')


@dataclass(frozen=True)
class Review:
    reviewed: str
    registered: int
    identity: str
    returns: str
    independent: str
    history: str


# Dated reviews of public business/contact details, terms, history and independent
# corroboration. No endorsement of fulfillment, licensing, individual orders or reviews.
# Recheck all four references before renewing. Only the apex and its www alias match.
REVIEWS = {
    'elverys.ie': Review('2026-12-20', 2003,
        'https://www.elverys.ie/pages/corporate-information',
        'https://www.elverys.ie/pages/returns-policy',
        'https://ie.trustpilot.com/review/elverys.ie',
        'https://www.scam-detector.com/validator/elverys-ie-review/'),
    'prosportskw.com': Review('2026-12-20', 2009,
        'https://www.prosportskw.com/ar/pages/contact-us',
        'https://www.prosportskw.com/pages/faq',
        'https://www.daleeeel.com/en-kw/chain/5538/pro-sports-kuwait',
        'https://yqqlm.com/web/prosportskw.com'),
    'plug.tech': Review('2026-12-20', 2021,
        'https://www.plug.tech/policies/contact-information',
        'https://www.plug.tech/blogs/help-center/international-shipping-policy',
        'https://www.trustpilot.com/review/plug.tech',
        'https://www.whois.com/whois/plug.tech'),
    'tennisnuts.com': Review('2026-12-20', 1999,
        'https://www.tennisnuts.com/shop/customer-service/contact-us.html',
        'https://www.tennisnuts.com/shop/customer-service/returns-refunds.html',
        'https://www.trustpilot.com/review/www.tennisnuts.com',
        'https://webrate.org/site/tennisnuts.com/'),
}


def host_of(url):
    if not https_url(url):
        return ''
    try:
        raw = urlsplit(url).hostname
        host = idna.encode(raw, uts46=True, std3_rules=True).decode('ascii').removesuffix('.')
        if not DOMAIN.fullmatch(host):
            return ''
        return host
    except (ValueError, UnicodeError, idna.IDNAError):
        pass
    return ''


def parse_feed(body):
    if not 0 < len(body) <= MAX_BYTES:
        raise ValueError('size')
    domains = set()
    bad = 0
    for line in body.decode('utf-8-sig').splitlines():
        line = line.strip().lower()
        if not line or line.startswith(('#', '!')):
            continue
        if not line.isascii():
            try:
                line = idna.encode(line, uts46=True).decode('ascii')
            except idna.IDNAError:
                bad += 1
                continue
        if DOMAIN.fullmatch(line):
            domains.add(line)
        else:
            bad += 1
    # Reject error pages, truncated downloads and unexpectedly broad lists.
    if not 500 <= len(domains) <= 350000 or bad > len(domains) // 25:
        raise ValueError('format')
    return frozenset(domains)


def cache_file(path, body):
    tmp = path.with_suffix(f'.{os.getpid()}.part')
    tmp.write_bytes(body)
    tmp.replace(path)


class Warnings:
    """Refresh snapshots independently, keeping a last good copy for up to one day."""
    def __init__(self, folder):
        self.folder = folder
        self.data = {}
        self.task = None

    def load(self):
        for key in FEEDS:
            path = self.folder / ('market-' + key + '.txt')
            try:
                stamp = int(path.stat().st_mtime)
                if 0 <= time.time() - stamp < DAY and path.stat().st_size <= MAX_BYTES:
                    self.data[key] = (stamp, parse_feed(path.read_bytes()))
            except (ValueError, OSError):
                continue

    async def update(self, key, client):
        try:
            async with asyncio.timeout(25):
                async with client.stream('GET', FEEDS[key]) as response:
                    if response.status_code != 200:
                        raise ValueError('status')
                    body = bytearray()
                    async for chunk in response.aiter_bytes(65536):
                        if len(body) + len(chunk) > MAX_BYTES:
                            raise ValueError('size')
                        body.extend(chunk)
            domains = await asyncio.to_thread(parse_feed, body)
            prior = self.data.get(key)
            if prior and len(domains) < len(prior[1]) // 3:
                raise ValueError('partial')
            self.data[key] = (int(time.time()), domains)
            print('MARKET WARNINGS', key, len(domains), flush=True)
            await asyncio.to_thread(cache_file, self.folder / ('market-' + key + '.txt'), body)
        except (TimeoutError, httpx.HTTPError, OSError, ValueError) as exc:
            print('MARKET WARNINGS', key, type(exc).__name__, flush=True)

    async def run(self):
        await asyncio.to_thread(self.load)
        while True:
            due = [k for k in FEEDS if time.time() - self.data.get(k, (0,))[0] >= 3600]
            if due:
                async with httpx.AsyncClient(timeout=12, follow_redirects=False) as client:
                    await asyncio.gather(*(self.update(k, client) for k in due))
            await asyncio.sleep(300)

    def active(self):
        now = time.time()
        return {k: v for k, v in self.data.items() if 0 <= now - v[0] < DAY}


def listed(host, feeds):
    # Match domain boundaries, including subdomains of an explicitly listed host.
    parts = host.split('.')
    return any('.'.join(parts[i:]) in domains for _, domains in feeds.values()
               for i in range(len(parts) - 1))


def check_prices(items):
    # Compare identical, model-specific titles in the same currency. A low price
    # only prompts the shopper to check the offer, never removes or accuses a shop.
    groups = defaultdict(dict)
    observations = []
    for item in items:
        name = ' '.join(str(item['title']).casefold().split())
        if len(name) < 14 or not re.search(r'\d', name):
            continue
        try:
            price = float(item['price'])
        except (TypeError, ValueError, OverflowError):
            continue
        if not math.isfinite(price) or price <= 0:
            continue
        prices = groups[name, item['currency']]
        host = item['host'].removeprefix('www.')
        prices[host] = min(prices.get(host, price), price)
        observations.append((item, host, price, prices))
    for item, host, price, prices in observations:
        if len(prices) >= 4:
            peers = [p for h, p in prices.items() if h != host]
            if price < median(peers) * .4:
                item['price_check'] = True


def assess(items, feeds):
    today = datetime.now(timezone.utc).date()
    decisions = {}
    visible = []
    for row in items:
        host = host_of(row['url'])
        if not host or ('image' in row and listed(host_of(row['image']), feeds)):
            continue
        if host not in decisions:
            review = REVIEWS.get(host.removeprefix('www.'))
            if listed(host, feeds):
                decisions[host] = 'blocked', None
            elif (review and len(feeds) == len(FEEDS)
                  and 0 <= (today - date.fromisoformat(review.reviewed)).days < 90):
                decisions[host] = 'reviewed', asdict(review)
            else:
                decisions[host] = 'unknown', None
        status, evidence = decisions[host]
        if status == 'blocked':
            continue
        row = dict(row, host=host, trust=status)
        row.pop('evidence', None)
        row.pop('price_check', None)
        if evidence:
            row['evidence'] = evidence
        visible.append(row)
    check_prices(visible)
    visible.sort(key=lambda row: ({'local': 0, 'global': 1}.get(row['scope'], 2),
                                  row['trust'] != 'reviewed'))
    return visible


class Reports:
    """Private, aggregate review inbox. Reports never change a public badge."""
    def __init__(self, folder):
        self.path = folder / 'market-reports.sqlite3'
        self.shown = OrderedDict()
        self.clients = OrderedDict()

    def register(self, items):
        now = time.monotonic()
        for item in items:
            host = item['host']
            self.shown[host] = now
            self.shown.move_to_end(host)
            if len(self.shown) > 20000:
                self.shown.popitem(last=False)

    def save(self, host, reason):
        day = int(time.time() // DAY)
        with closing(sqlite3.connect(self.path, timeout=2)) as db, db:
            db.execute('''CREATE TABLE IF NOT EXISTS reports(
                day INTEGER, host TEXT, reason TEXT, total INTEGER,
                PRIMARY KEY(day, host, reason))''')
            db.execute('DELETE FROM reports WHERE day < ?', (day-89,))
            db.execute('''INSERT INTO reports VALUES(?,?,?,1)
                ON CONFLICT(day,host,reason) DO UPDATE SET total=total+1''',
                (day, host, reason))

    async def accept(self, request, host, reason):
        if request.headers.get('origin') not in ('https://findzia.com','https://www.findzia.com'):
            raise HTTPException(403, 'origin')
        now = time.monotonic()
        if (reason not in REASONS or host not in self.shown or now-self.shown[host] >= DAY):
            raise HTTPException(422, 'report')
        key = hash(request.client.host if request.client else '')
        start, hosts = self.clients.pop(key, (now, set()))
        if now - start >= DAY:
            start, hosts = now, set()
        self.clients[key] = start, hosts
        if len(self.clients) > 4096:
            self.clients.popitem(last=False)
        if host in hosts:
            return
        if len(hosts) >= 10:
            raise HTTPException(429, 'reports')
        hosts.add(host)
        try:
            await asyncio.to_thread(self.save, host, reason)
            print('MARKET STORE REPORT', host, reason, flush=True)
        except (OSError, sqlite3.Error):
            hosts.discard(host)
            raise HTTPException(503, 'unavailable')


def install(app, store, reply):
    folder = Path(store.path).parent
    warnings = Warnings(folder)
    reports = Reports(folder)

    @app.on_event('startup')
    async def start():
        warnings.task = asyncio.create_task(warnings.run())

    @app.on_event('shutdown')
    async def stop():
        if warnings.task:
            warnings.task.cancel()
            await asyncio.gather(warnings.task, return_exceptions=True)

    @app.post('/api/listings/discover/report')
    async def report(request: Request, host: str, reason: str):
        await reports.accept(request, host, reason)
        return reply({'received': True})

    def screen(items):
        feeds = warnings.active()
        visible = assess(items, feeds)
        reports.register(visible)
        return visible, {k: stamp for k, (stamp, _) in feeds.items()}

    return screen


if __name__ == '__main__':
    # Read only on the server. No public endpoint for seeing reports or changing status.
    path = Path(os.getenv('FINDZIA_LISTINGS_DB') or '/data/findzia-listings.sqlite3')
    inbox = Reports(path.parent).path
    if inbox.is_file():
        with closing(sqlite3.connect(inbox.resolve().as_uri()+'?mode=ro', uri=True)) as db:
            for row in db.execute("""SELECT host, reason, SUM(total), date(MAX(day)*86400,'unixepoch')
                    FROM reports WHERE day>=? GROUP BY host, reason ORDER BY SUM(total) DESC""",
                    (int(time.time()//DAY)-89,)):
                print(*row)
