"""Direct customer requests. Separate from AI, analytics and search history."""
import asyncio
import json
import re
import secrets
import sqlite3
import time
from collections import deque
from contextlib import closing

from fastapi import HTTPException, Request

TOPICS = {'listings', 'account', 'payments', 'search', 'technical', 'other'}
LABEL = r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
EMAIL = re.compile(r'[a-z0-9_+.-]{1,64}@(?:' + LABEL + r'\.)+[a-z]{2,63}', re.I | re.ASCII)
RETENTION = 30 * 86400


def transact(path, action, *args):
    now = int(time.time())
    with closing(sqlite3.connect(path, timeout=4)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA secure_delete=ON')
        db.execute('BEGIN IMMEDIATE')
        db.execute("""CREATE TABLE IF NOT EXISTS tickets(
            id INTEGER PRIMARY KEY, ref TEXT UNIQUE, nonce TEXT UNIQUE,
            email TEXT, topic TEXT, message TEXT, created INTEGER, closed INTEGER DEFAULT 0)""")
        db.execute('CREATE INDEX IF NOT EXISTS ticket_dates ON tickets(created)')
        db.execute('DELETE FROM tickets WHERE created <= ?', (now - RETENTION,))
        if action is not None:
            return action(db, now, *args)


def submit(db, now, nonce, email, topic, message):
    row = db.execute('SELECT * FROM tickets WHERE nonce=?', (nonce,)).fetchone()
    if row:
        if (row['email'], row['topic'], row['message']) != (email, topic, message):
            raise HTTPException(409, 'conflict')
        return {'ref': row['ref']}
    total, sender = db.execute('SELECT count(*),count(CASE WHEN email=? COLLATE NOCASE THEN 1 END) FROM tickets WHERE created>?',
                               (email, now - 3600)).fetchone()
    if total >= 300 or sender >= 6:
        raise HTTPException(429, 'limit')
    ref = 'FZ-' + secrets.token_hex(5).upper()
    db.execute('INSERT INTO tickets(ref,nonce,email,topic,message,created) VALUES(?,?,?,?,?,?)',
               (ref, nonce, email, topic, message, now))
    return {'ref': ref}


def inbox(db, now, closed, offset, count_only):
    result = {'open': db.execute('SELECT count(*) FROM tickets WHERE closed=0').fetchone()[0]}
    if not count_only:
        rows = db.execute("""SELECT ref,email,topic,message,created FROM tickets
                             WHERE closed=? ORDER BY id DESC LIMIT 21 OFFSET ?""", (closed, offset)).fetchall()
        result.update(items=[dict(r) for r in rows[:20]], more=len(rows) > 20)
    return result


def status(db, now, ref, closed):
    if not db.execute('UPDATE tickets SET closed=? WHERE ref=?', (closed, ref)).rowcount:
        raise HTTPException(404, 'missing')
    return {'ok': True}


def install_contact(app, path, origins, identify, reply):
    recent = deque(maxlen=4000)

    async def run(action, *args):
        try:
            return reply(await asyncio.to_thread(transact, path, action, *args))
        except (OSError, sqlite3.Error):
            raise HTTPException(503, 'unavailable') from None

    async def cleanup():
        while True:
            try:
                await run(None)
            except HTTPException:
                pass  # Retry next hour and on every read/write.
            await asyncio.sleep(3600)

    @app.on_event('startup')
    async def start_contact():
        app.state.contact_cleanup = asyncio.create_task(cleanup())

    @app.on_event('shutdown')
    async def stop_contact():
        app.state.contact_cleanup.cancel()

    async def authorize(request):
        if (request.headers.get('origin') not in origins or
                not request.headers.get('authorization', '').lower().startswith('bearer ') or
                not await identify(request)):
            raise HTTPException(403, 'forbidden')

    @app.post('/api/support/tickets')
    async def create_ticket(request: Request):
        if request.headers.get('origin') not in origins:
            raise HTTPException(403, 'origin')
        if request.headers.get('content-type', '').split(';')[0].lower() != 'application/json':
            raise HTTPException(415, 'json')
        peer = request.client.host if request.client else ''
        now = time.monotonic()
        while recent and recent[0][0] <= now - 60:
            recent.popleft()
        if sum(p == peer for _, p in recent) >= 20:
            raise HTTPException(429, 'limit')
        recent.append((now, peer))
        raw = bytearray()
        async for chunk in request.stream():
            if len(raw) + len(chunk) > 8192:
                raise HTTPException(413, 'size')
            raw.extend(chunk)
        try:
            data = json.loads(raw.decode('utf8'))
        except (ValueError, RecursionError):
            raise HTTPException(400, 'json') from None
        keys = ('request_id', 'email', 'topic', 'message')
        if not isinstance(data, dict) or set(data) != set(keys) or not all(isinstance(v, str) for v in data.values()):
            raise HTTPException(400, 'fields')
        nonce, email, topic, message = (data[k].strip() for k in keys)
        if (not re.fullmatch('[a-f0-9]{32}', nonce) or topic not in TOPICS or
                len(email) > 254 or not EMAIL.fullmatch(email) or email.startswith('.') or
                '..' in email or '.@' in email or not 1 <= len(message) <= 1200 or
                re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ud800-\udfff]', message)):
            raise HTTPException(400, 'invalid')
        return await run(submit, nonce, email, topic, message)

    @app.post('/api/insights/tickets')
    async def list_tickets(request: Request, closed: bool = False, offset: int = 0, count_only: bool = False):
        await authorize(request)
        return await run(inbox, closed, max(0, min(offset, 250000)), count_only)

    @app.post('/api/insights/tickets/{ref}/status')
    async def change_status(request: Request, ref: str, closed: bool):
        await authorize(request)
        return await run(status, ref, closed)
