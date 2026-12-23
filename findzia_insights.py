"""Owner-only Findzia aggregates. Never return raw sessions, identities or search text."""
import asyncio
import hashlib
import json
import re
import sqlite3
import time
from collections import Counter, deque
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

DAY = 86400
OFFSET = 10800  # Asia/Kuwait
OWNER = '3977f7851a615212e8352808fe49537626122be5bf99e7810ca45c1c693675b0'
SEARCH = {'/api/search': 'text', '/api/search/stream': 'text',
          '/api/search/image': 'image', '/api/search/image/stream': 'image',
          '/api/services/search': 'services'}


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def owner(member):
    return member['provider'] == 'google' and digest(member['email'].strip().lower()) == OWNER


def kw_day(timestamp):
    return (int(timestamp) + OFFSET) // DAY


def label(day):
    return (date(1970, 1, 1) + timedelta(days=day)).isoformat()


def prepare(path):
    with closing(sqlite3.connect(path, timeout=2)) as db:
        db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS visits(
                day INTEGER, visit TEXT, visitor TEXT NOT NULL, country TEXT NOT NULL,
                seconds INTEGER NOT NULL, searches INTEGER NOT NULL, internal INTEGER NOT NULL,
                PRIMARY KEY(day,visit));
            CREATE TABLE IF NOT EXISTS measurement(id INTEGER PRIMARY KEY, started INTEGER NOT NULL);
            INSERT OR IGNORE INTO measurement VALUES(1,unixepoch());
        """)


def record(path, data, internal, now):
    day = data['day']
    if day != kw_day(now) and not (day == kw_day(now-120) and day < kw_day(now)):
        raise HTTPException(400, 'day')
    with closing(sqlite3.connect(path, timeout=2)) as db, db:
        db.execute('DELETE FROM visits WHERE day<?', (kw_day(now)-30,))
        db.execute("""INSERT INTO visits VALUES(?,?,?,?,?,?,?)
            ON CONFLICT(day,visit) DO UPDATE SET seconds=max(seconds,excluded.seconds),
            searches=max(searches,excluded.searches),internal=max(internal,excluded.internal),
            country=CASE WHEN excluded.country='' THEN country ELSE excluded.country END""",
            (day, digest(data['visit']), digest(data['visitor']), data['country'],
             data['seconds'], data['searches'], int(internal)))


def live_grants(db, start):
    tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    live = {}
    if 'fz_apple_transactions' in tables:
        for row in db.execute("""SELECT grant_id FROM fz_apple_transactions
                WHERE lower(environment)='production' AND revoked=0 AND created>=?""", (start,)):
            live[row[0]] = 'apple'
    if 'fz_mf_orders' in tables:
        for row in db.execute("SELECT invoice FROM fz_mf_orders WHERE mode='live' AND state='paid' AND invoice IS NOT NULL"):
            live[digest('myfatoorah_live:' + str(row[0]))] = 'mf'
    if 'fz_billing_events' in tables:
        for row in db.execute("""SELECT event FROM fz_billing_events WHERE provider='paddle_live'
                AND event LIKE 'txn:%' AND created>=?""", (start,)):
            live[digest('paddle_live:' + row[0][4:])] = 'paddle'
    return live


def summary(accounts, store, path, days, exclude, now):
    end = kw_day(now)
    first = end - days + 1
    start = first * DAY - OFFSET
    daily = {i:dict(date=label(i), sessions=0, market=0, searches=0, ads=0, purchases=0)
             for i in range(first, end+1)}
    out = dict(updated=now, days=list(daily.values()), exclude=exclude)
    blocked = set()
    with accounts.connect() as db:
        if exclude:
            for m in db.execute("""SELECT id,provider,email FROM fz_members
                    WHERE provider='google' OR provider LIKE '%review%'"""):
                if m['provider'] != 'google' or owner(m):
                    blocked.add(m['id'])
            if blocked and db.execute("SELECT 1 FROM sqlite_master WHERE name='fz_guests'").fetchone():
                linked = db.execute('SELECT member,linked_member FROM fz_guests WHERE linked_member IS NOT NULL')
                blocked.update(r[0] for r in linked if r[1] in blocked)
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='fz_credit_requests'").fetchone():
            search, purchases = Counter(), Counter()
            searchers, buyers = set(), set()
            for r in db.execute("""SELECT r.path,r.member,r.created,g.member linked,m.provider
                    FROM fz_credit_requests r LEFT JOIN fz_credit_grants g ON g.id=r.grant_id
                    JOIN fz_members m ON m.id=r.member
                    WHERE r.created BETWEEN ? AND ? AND r.state='spent'""", (start, now)):
                kind = SEARCH.get(r['path'])
                if not kind or r['member'] in blocked or r['linked'] in blocked:
                    continue
                search[kind] += 1
                daily[kw_day(r['created'])]['searches'] += 1
                if r['provider'] != 'guest':
                    searchers.add(r['member'])
            live = live_grants(db, start)
            for r in db.execute("""SELECT l.member,l.grant_id,l.created FROM fz_credit_ledger l
                    JOIN fz_credit_grants g ON g.id=l.grant_id
                    WHERE l.created BETWEEN ? AND ? AND l.delta>0 AND g.revoked=0
                    AND l.reason IN ('verified_purchase','apple_verified_purchase')""", (start, now)):
                channel = live.get(r['grant_id'])
                if not channel or r['member'] in blocked:
                    continue
                buyers.add(r['member'])
                purchases[channel] += 1
                daily[kw_day(r['created'])]['purchases'] += 1
            out.update(searches=sum(search.values()), search=search, purchases=sum(purchases.values()),
                       paid=purchases, buyers=len(buyers), searchers=len(searchers),
                       converted=len(buyers & searchers))
    if store.ready:
        advertisers, publishers = set(), set()
        statuses, markets = Counter(), Counter()
        active = published = 0
        with closing(store.connect()) as db:
            for r in db.execute("""SELECT owner,created,state,country,published,expires_at FROM listings
                    WHERE created>=? OR state='approved'""", (start,)):
                if r['owner'] in blocked:
                    continue
                state = r['state']
                if state in ('queued','approved') and 0 < r['expires_at'] <= now:
                    state = 'expired'
                active += int(state == 'approved')
                if not start <= r['created'] <= now:
                    continue
                statuses[state] += 1
                markets[r['country'].upper()] += 1
                daily[kw_day(r['created'])]['ads'] += 1
                advertisers.add(r['owner'])
                if r['published'] or state == 'approved':
                    publishers.add(r['owner'])
                    published += 1
        out.update(ads=sum(statuses.values()), advertisers=len(advertisers), publishers=len(publishers),
                   published=published, active=active, status=statuses, markets=markets)
    if path is not None:
        with closing(sqlite3.connect(path, timeout=2)) as db:
            started = db.execute('SELECT started FROM measurement WHERE id=1').fetchone()[0]
            for day, count, seconds, searches in db.execute("""SELECT day,count(*),sum(seconds),sum(searches)
                    FROM visits WHERE day BETWEEN ? AND ? AND internal<=? GROUP BY day""", (first, end, int(not exclude))):
                daily[day].update(sessions=count, market=searches, seconds=seconds)
            visitors = db.execute("""SELECT count(DISTINCT visitor) FROM visits
                    WHERE day BETWEEN ? AND ? AND internal<=?""", (first, end, int(not exclude))).fetchone()[0]
            countries = dict(db.execute("""SELECT country,count(*) FROM visits WHERE day BETWEEN ? AND ?
                    AND internal<=? AND country!='' GROUP BY country ORDER BY 2 DESC""", (first, end, int(not exclude))))
            out.update(started=started, visitors=visitors, countries=countries,
                       seconds=sum(d.get('seconds',0) for d in daily.values()),
                       sessions=sum(d['sessions'] for d in daily.values()),
                       market=sum(d['market'] for d in daily.values()))
    return out


def install_insights(app, accounts, store):
    path = Path(store.path).with_name('findzia-insights.sqlite3')
    ready = False
    recent = deque()
    lock = asyncio.Lock()

    async def initialize():
        nonlocal ready
        if not ready:
            async with lock:
                if not ready:
                    try:
                        await asyncio.to_thread(prepare, path)
                        ready = True
                    except (OSError, sqlite3.Error):
                        return False
        return True

    @app.on_event('startup')
    async def start_measurement():
        await initialize()

    def reply(body):
        return JSONResponse(body, headers={'Cache-Control':'private, no-store', 'Vary':'Authorization, Origin'})

    async def identify(request):
        member = await asyncio.to_thread(accounts.member, accounts.token(request))
        return owner(member)

    from findzia_contact import install_contact
    install_contact(app, path.with_name('findzia-contact.sqlite3'), accounts.origins, identify, reply)

    @app.post('/api/insights/access')
    async def access(request: Request):
        if request.headers.get('origin') not in accounts.origins:
            raise HTTPException(403, 'origin')
        return reply({'owner': await identify(request)})

    @app.post('/api/insights/summary')
    async def report(request: Request, days: int=7, exclude: bool=True):
        if request.headers.get('origin') not in accounts.origins or not await identify(request):
            raise HTTPException(403, 'forbidden')
        if days not in (1, 7, 30):
            raise HTTPException(400, 'period')
        db = path if await initialize() else None
        try:
            return reply(await asyncio.to_thread(summary, accounts, store, db, days, exclude, int(time.time())))
        except sqlite3.Error:
            raise HTTPException(503, 'metrics_unavailable')

    @app.post('/api/insights/visit')
    async def visit(request: Request):
        if request.headers.get('origin') not in accounts.origins:
            raise HTTPException(403, 'origin')
        if request.headers.get('content-type','').split(';')[0].strip() != 'application/json':
            raise HTTPException(415, 'json')
        # Independent of login/checkout quotas. Bound both payload and write volume.
        tick = time.monotonic()
        while recent and recent[0] <= tick-10:
            recent.popleft()
        if len(recent) >= 600:
            raise HTTPException(429, 'busy')
        recent.append(tick)
        raw = bytearray()
        async for chunk in request.stream():
            if len(raw)+len(chunk) > 512:
                raise HTTPException(413, 'size')
            raw.extend(chunk)
        try:
            data = json.loads(raw)
        except (ValueError, RecursionError):
            raise HTTPException(400, 'json')
        if (not isinstance(data, dict)
            or set(data) != {'day','visit','visitor','seconds','searches','country'}
            or not all(type(data[k]) is int for k in ('seconds','searches','day'))
            or not (0 <= data['seconds'] <= DAY and 0 <= data['searches'] <= 2000)
            or not all(isinstance(data[k],str) and re.fullmatch('[a-f0-9]{32}',data[k])
                       for k in ('visit','visitor'))
            or not isinstance(data['country'],str) or not re.fullmatch('(?:[A-Z]{2})?',data['country'])):
            raise HTTPException(400, 'payload')
        internal = await identify(request) if request.headers.get('authorization') else False
        if not await initialize():
            raise HTTPException(503, 'unavailable')
        try:
            await asyncio.to_thread(record, path, data, internal, int(time.time()))
        except sqlite3.Error:
            raise HTTPException(503, 'busy')
        return reply({'ok': True})
