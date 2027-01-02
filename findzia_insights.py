"""Owner-only Findzia aggregates. Never return raw sessions, identities or search text."""
import asyncio
import hashlib
import json
import os
import logging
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


# GA4 receives only the allowlisted numeric dashboard rollups. No account,
# payment, browser, listing, search input or support ticket identifiers.
def ga_reports(report, days):
    suffix = f'_{days}d'
    def event(name, **fields):
        return {'name':'fz_'+name+suffix, 'params':{
            'fz_report_day':report['days'][-1]['date'], **fields}}
    searches, status, paid = report['search'], report['status'], report['paid']
    def ratio(a, b, factor=1):
        return round(factor*report[a]/report[b], 4) if report[b] else None
    def defined(**pairs):
        return {k:v for k,v in pairs.items() if v is not None}
    yield event('usage', fz_visitors=report['visitors'], fz_visits=report['sessions'],
                fz_active_sec=report['seconds'], fz_market_searches=report['market'],
                fz_all_searches=report['searches']+report['market'],
                fz_smart_services=report['searches'], fz_text=searches.get('text',0),
                fz_photo=searches.get('image',0), fz_services=searches.get('services',0),
                **defined(fz_sec_visit=ratio('seconds','sessions'),
                          fz_sec_visitor=ratio('seconds','visitors')))
    yield event('listings', fz_advertisers=report['advertisers'], fz_submitted=report['ads'],
                fz_publishers=report['publishers'], fz_published=report['published'],
                fz_active_ads=report['active'],
                **{'fz_ads_'+k:status.get(k,0) for k in
                   ('approved','queued','changes','rejected','withdrawn','expired')},
                **defined(fz_publish_pct=ratio('published','ads',100)))
    yield event('payments', fz_orders=report['purchases'], fz_buyers=report['buyers'],
                fz_searchers=report['searchers'], fz_converted=report['converted'],
                fz_apple=paid.get('apple',0), fz_myfatoorah=paid.get('mf',0),
                fz_paddle=paid.get('paddle',0),
                **defined(fz_conversion_pct=ratio('converted','searchers',100)))
    # Country counts are additive across dates. Keep them separate from totals.
    if days == 1:
        for code in sorted(set(report['countries']) | set(report['markets'])):
            if re.fullmatch('[A-Z]{2}',code):
                yield event('market',fz_market_code=code,
                            fz_country_visits=report['countries'].get(code,0),
                            fz_country_ads=report['markets'].get(code,0))


def ga_post(secret, payload):
    import urllib.request
    from urllib.parse import urlencode
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None
    query = urlencode({'measurement_id':'G-8TE49Q3ZND','api_secret':secret})
    req = urllib.request.Request('https://www.google-analytics.com/mp/collect?'+query,
        data=json.dumps(payload,allow_nan=False).encode(),headers={'Content-Type':'application/json'})
    with urllib.request.build_opener(NoRedirect).open(req,timeout=12) as response:
        return 200 <= response.status < 300


def export_day(accounts, store, path, now, secret):
    if not secret or not store.ready:
        return
    end = kw_day(now)*DAY - OFFSET - 1
    if now-end < 301:  # allow delayed beacons after Kuwait midnight
        return
    day = kw_day(end)
    with closing(sqlite3.connect(path,timeout=3)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS ga_delivery(
            day INTEGER PRIMARY KEY, state TEXT NOT NULL)""")
        if db.execute('SELECT 1 FROM ga_delivery WHERE day=?',(day,)).fetchone():
            return
    events=[]
    for days in (1,7,30):
        report=summary(accounts,store,path,days,True,end)
        if 'search' not in report or 'status' not in report or report['started']>end:
            return
        events.extend(ga_reports(report,days))
    # Reserve once across workers/redeploys. An ambiguous timeout must never
    # cause an automatic replay of metrics already delivered.
    with closing(sqlite3.connect(path,timeout=3)) as db, db:
        if not db.execute("INSERT OR IGNORE INTO ga_delivery VALUES(?,'sending')",(day,)).rowcount:
            return
    ok=False
    try:
        for i in range(0,len(events),25):
            # One fixed reporting client, no user ID, sessions, purchase or page views.
            payload={'client_id':'1885939510.1767225600','timestamp_micros':end*1000000,
                     'consent':{'ad_user_data':'DENIED','ad_personalization':'DENIED'},
                     'events':events[i:i+25]}
            if not ga_post(secret,payload):
                raise RuntimeError('GA collection failed')
        ok=True
    finally:
        with closing(sqlite3.connect(path,timeout=3)) as db, db:
            db.execute('UPDATE ga_delivery SET state=? WHERE day=?',
                       ('sent' if ok else 'check', day))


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

    task = None

    async def daily(secret):
        while True:
            try:
                if await initialize():
                    await asyncio.to_thread(export_day, accounts, store, path, int(time.time()), secret)
            except Exception:
                # Never log request URLs, keys or report contents.
                logging.getLogger(__name__).warning('Check Findzia GA4 delivery')
            await asyncio.sleep(900)

    @app.on_event('startup')
    async def start_measurement():
        nonlocal task
        await initialize()
        secret = os.environ.get('FINDZIA_GA4_INSIGHTS_SECRET','').strip()
        if secret and task is None:
            task = asyncio.create_task(daily(secret))

    @app.on_event('shutdown')
    async def stop_measurement():
        nonlocal task
        if task:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
            task = None

    def reply(body):
        return JSONResponse(body, headers={'Cache-Control':'private, no-store', 'Vary':'Authorization, Origin'})

    async def identify(request):
        member = await asyncio.to_thread(accounts.member, accounts.token(request))
        return owner(member)

    from findzia_contact import install_contact
    install_contact(app, path.with_name('findzia-contact.sqlite3'), accounts.origins, identify, reply)
    from findzia_business import install as install_business
    install_business(app,path.with_name('findzia-business.sqlite3'),accounts.origins,identify,reply)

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
