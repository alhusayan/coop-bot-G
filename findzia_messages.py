"""Private text conversations. Identity and listing owner are resolved on the server."""
import asyncio
from contextlib import closing
import hashlib
import json
import re
import time
import uuid

from fastapi import HTTPException, Request

SCHEMA = """
CREATE TABLE IF NOT EXISTS listing_chats(
 id TEXT PRIMARY KEY, listing TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
 buyer TEXT NOT NULL, seller TEXT NOT NULL, last_id INTEGER NOT NULL DEFAULT 0,
 UNIQUE(listing,buyer), CHECK(buyer<>seller));
CREATE INDEX IF NOT EXISTS chats_buyer ON listing_chats(buyer,last_id DESC);
CREATE INDEX IF NOT EXISTS chats_seller ON listing_chats(seller,last_id DESC);
CREATE TABLE IF NOT EXISTS chat_messages(
 id INTEGER PRIMARY KEY AUTOINCREMENT, chat TEXT NOT NULL REFERENCES listing_chats(id) ON DELETE CASCADE,
 sender TEXT NOT NULL, recipient TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
 nonce TEXT NOT NULL, unread INTEGER NOT NULL DEFAULT 1, UNIQUE(sender,nonce));
CREATE INDEX IF NOT EXISTS chat_history ON chat_messages(chat,id);
CREATE INDEX IF NOT EXISTS chat_unread ON chat_messages(recipient,chat) WHERE unread=1;
CREATE INDEX IF NOT EXISTS chat_rate ON chat_messages(sender,created);
CREATE INDEX IF NOT EXISTS chat_expiry ON chat_messages(created);
CREATE TABLE IF NOT EXISTS chat_blocks(
 member TEXT NOT NULL, blocked TEXT NOT NULL, PRIMARY KEY(member,blocked));
"""


def cleanup(db, now):
    db.execute('DELETE FROM chat_messages WHERE created<?', (now-90*86400,))
    db.execute('DELETE FROM listing_chats WHERE NOT EXISTS(SELECT 1 FROM chat_messages WHERE chat=listing_chats.id)')


def check_id(value):
    if not isinstance(value,str) or not re.fullmatch('[a-f0-9]{32}',value):
        raise HTTPException(422,'invalid')
    return value


def own_chat(db, member, key):
    row=db.execute("""SELECT * FROM listing_chats WHERE id=? AND (buyer=? OR seller=?)""",
                   (check_id(key),member,member)).fetchone()
    if not row:
        raise HTTPException(404,'missing')
    return row


def ad_info(db, key, lang):
    row=db.execute("""SELECT l.id,l.owner,l.allow_chat,CASE WHEN l.expires_at>0 AND l.expires_at<=unixepoch()
        THEN 'expired' ELSE l.state END AS state,l.seller_name,l.photo IS NOT NULL AS photo,l.price,l.currency,
        coalesce(nullif(t.title,''),l.title) AS title FROM listings l LEFT JOIN listing_copy t
        ON t.listing=l.id AND t.lang=? WHERE l.id=?""",(lang[:8],check_id(key))).fetchone()
    if not row:
        raise HTTPException(404,'missing')
    if row['state']!='approved':
        return row['owner'],dict(id=key,active=False)
    return row['owner'],dict(id=key,active=True,allow_chat=bool(row['allow_chat']),title=row['title'],photo=bool(row['photo']),
                             price=row['price'],currency=row['currency'],seller=row['seller_name'])


def block_state(db, me, other):
    return bool(db.execute('SELECT 1 FROM chat_blocks WHERE member=? AND blocked=?',(me,other)).fetchone())


def info(db, member, chat, lang):
    seller, ad=ad_info(db,chat['listing'],lang)
    selling=member==seller
    other=chat['buyer'] if selling else seller
    blocked=block_state(db,member,other)
    return dict(thread=chat['id'],ad=ad,selling=selling,blocked=blocked,
                writable=ad['active'] and ad['allow_chat'] and not blocked and not block_state(db,other,member))


def inbox(connect, member, lang, before, unread_only=False, listing=''):
    if listing:
        check_id(listing)
    with closing(connect()) as db:
        db.execute('BEGIN')
        rows=db.execute("""SELECT c.*,m.body,m.created,m.sender,m.unread FROM listing_chats c
            JOIN chat_messages m ON m.id=c.last_id WHERE (c.buyer=? OR c.seller=?) AND c.last_id<?
            AND (?=0 OR (m.unread=1 AND m.recipient=?))
            AND (?='' OR (c.listing=? AND c.seller=?))
            ORDER BY c.last_id DESC LIMIT 31""",
            (member,member,before or 2**63-1,unread_only,member,listing,listing,member)).fetchall()
        items=[dict(info(db,member,r,lang),preview=r['body'],created=r['created'],
                    unread=bool(r['unread'] and r['sender']!=member)) for r in rows[:30]]
        return dict(items=items,next=rows[29]['last_id'] if len(rows)>30 else 0)


def unread(connect, member):
    with closing(connect()) as db:
        # Count conversations, using the partial unread index. No previews leave this endpoint.
        count=db.execute('SELECT COUNT(DISTINCT chat) FROM chat_messages WHERE recipient=? AND unread=1',
                         (member,)).fetchone()[0]
        return dict(unread=count>0,count=count)


def history(connect, member, thread, listing, lang, before, after):
    with closing(connect()) as db:
        db.execute('BEGIN')
        if thread:
            chat=own_chat(db,member,thread)
        else:
            seller,ad=ad_info(db,listing,lang)
            if not ad['active'] or not ad['allow_chat']:
                raise HTTPException(404,'missing')
            if member==seller:
                return dict(own=True,ad=ad)
            chat=db.execute('SELECT * FROM listing_chats WHERE listing=? AND buyer=?',(listing,member)).fetchone()
            if not chat:
                return dict(thread='',ad=ad,selling=False,items=[],blocked=block_state(db,member,seller),
                            writable=not (block_state(db,member,seller) or block_state(db,seller,member)))
        order='ASC' if after else 'DESC'
        rows=db.execute(f"""SELECT id,sender,body,created FROM chat_messages WHERE chat=? AND id<? AND id>?
                         ORDER BY id {order} LIMIT 51""",(chat['id'],before or 2**63-1,after)).fetchall()
        batch=rows[:50] if after else reversed(rows[:50])
        return dict(info(db,member,chat,lang),more=len(rows)>50,
                    items=[dict(id=r['id'],mine=r['sender']==member,body=r['body'],created=r['created']) for r in batch])


def change(connect, member, data):
    with closing(connect()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT 1 FROM listing_erased_owners WHERE owner_hash=?',
                      (hashlib.sha256(member.encode()).hexdigest(),)).fetchone():
            raise HTTPException(401,'session_expired')
        action=data.get('action')
        chat=own_chat(db,member,data['thread']) if data.get('thread') else None
        if chat:
            other=chat['buyer'] if member==chat['seller'] else chat['seller']
            key=chat['id']
            if action=='read':
                upto=data.get('through')
                if type(upto) is not int or not 0<upto<=chat['last_id']:
                    raise HTTPException(422,'invalid')
                db.execute('UPDATE chat_messages SET unread=0 WHERE recipient=? AND chat=? AND unread=1 AND id<=?',
                           (member,key,upto))
                return dict(ok=True)
            if action in ('block','unblock'):
                if action=='block':
                    db.execute('INSERT OR IGNORE INTO chat_blocks VALUES(?,?)',(member,other))
                else:
                    db.execute('DELETE FROM chat_blocks WHERE member=? AND blocked=?',(member,other))
                return dict(ok=True)
        if action!='send':
            raise HTTPException(422,'invalid')
        nonce=check_id(data.get('nonce'))
        body=data.get('body')
        if not isinstance(body,str) or not 0<len(body.strip())<=1000 or re.search(r'[\x00-\x08\x0b-\x1f\ud800-\udfff]',body):
            raise HTTPException(422,'invalid')
        body=body.strip()
        listing=chat['listing'] if chat else check_id(data.get('listing'))
        seller,ad=ad_info(db,listing,'')
        if not ad['active'] or not ad['allow_chat'] or (not chat and seller==member):
            raise HTTPException(403,'closed')
        if not chat:
            other=seller
            db.execute('INSERT OR IGNORE INTO listing_chats(id,listing,buyer,seller) VALUES(?,?,?,?)',
                       (uuid.uuid4().hex,listing,member,seller))
            key=db.execute('SELECT id FROM listing_chats WHERE listing=? AND buyer=?',(listing,member)).fetchone()[0]
        if block_state(db,member,other) or block_state(db,other,member):
            raise HTTPException(403,'closed')
        old=db.execute('SELECT * FROM chat_messages WHERE sender=? AND nonce=?',(member,nonce)).fetchone()
        if old:
            if old['chat']!=key or old['body']!=body:
                raise HTTPException(409,'invalid')
            return dict(thread=key,id=old['id'])
        now=int(time.time())
        for seconds,limit in ((60,20),(86400,500)):
            if db.execute('SELECT count(*) FROM chat_messages WHERE sender=? AND created>?',
                          (member,now-seconds)).fetchone()[0]>=limit:
                raise HTTPException(429,'slow')
        message=db.execute("""INSERT INTO chat_messages(chat,sender,recipient,body,created,nonce)
                               VALUES(?,?,?,?,?,?)""",(key,member,other,body,now,nonce)).lastrowid
        db.execute('UPDATE listing_chats SET last_id=? WHERE id=?',(message,key))
        db.execute('UPDATE chat_messages SET unread=0 WHERE chat=? AND recipient=? AND unread=1',(key,member))
        return dict(thread=key,id=message)


def install(app, store, owner, reply):
    def cursor(value):
        if not 0<=value<2**63:
            raise HTTPException(422,'invalid')
        return value

    @app.get('/api/listings/chat/unread')
    async def badge(request:Request):
        return reply(await asyncio.to_thread(unread,store.connect,await owner(request)))

    @app.get('/api/listings/chat/inbox')
    async def threads(request:Request,lang:str='',before:int=0,unread_only:bool=False,listing:str=""):
        return reply(await asyncio.to_thread(inbox,store.connect,await owner(request),lang,cursor(before),unread_only,listing))

    @app.get('/api/listings/chat/history')
    async def messages(request:Request,thread:str='',listing:str='',lang:str='',before:int=0,after:int=0):
        return reply(await asyncio.to_thread(history,store.connect,await owner(request),thread,listing,
                                            lang,cursor(before),cursor(after)))

    @app.post('/api/listings/chat/action')
    async def action(request:Request):
        member=await owner(request,True)
        raw=bytearray()
        async for part in request.stream():
            if len(raw)+len(part)>8192:
                raise HTTPException(413,'invalid')
            raw.extend(part)
        try:
            data=json.loads(raw)
            if not isinstance(data,dict):
                raise ValueError()
        except (ValueError,RecursionError):
            raise HTTPException(422,'invalid') from None
        return reply(await asyncio.to_thread(change,store.connect,member,data))
