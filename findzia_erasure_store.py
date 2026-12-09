"""Final account erasure inside the caller's SQLite write transaction.

This module has no network or filesystem operations. The caller first settles
work, revokes provider access, removes remote personal data, and starts BEGIN
IMMEDIATE. Minimal financial replay tombstones contain no account/member link.
"""
import hashlib
import json
import sqlite3

from findzia_review_access import ReviewAccess


_TARGETS = 'temp.fz_erasure_targets'
_GRANTS = 'temp.fz_erasure_grants'
_PADDLE = (('fz_paddle_', 'paddle_sandbox'), ('fz_paddle_live_', 'paddle_live'))
_WEB_PROVIDERS = {'paddle_live', 'paddle_sandbox', 'myfatoorah_live', 'myfatoorah_sandbox'}
_WEB_KINDS = {'transaction', 'subscription', 'invoice', 'event', 'billing_event', 'intent_hash'}


def _hash(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def _exists(db, table):
    return db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone() is not None


def initialize_erasure_tables(db):
    """Use execute, not executescript: never implicitly commit caller work."""
    for statement in (
        '''CREATE TABLE IF NOT EXISTS fz_erased_apple_transactions(
             environment TEXT NOT NULL,transaction_id TEXT NOT NULL,product TEXT NOT NULL,
             created INTEGER NOT NULL,PRIMARY KEY(environment,transaction_id))''',
        '''CREATE TABLE IF NOT EXISTS fz_erased_apple_tokens(
             hash TEXT PRIMARY KEY,created INTEGER NOT NULL)''',
        '''CREATE TABLE IF NOT EXISTS fz_erased_web_payments(
             provider TEXT NOT NULL,kind TEXT NOT NULL,reference TEXT NOT NULL,
             created INTEGER NOT NULL,PRIMARY KEY(provider,kind,reference))''',
        '''CREATE TABLE IF NOT EXISTS fz_erased_trial_devices(
             device TEXT PRIMARY KEY,created INTEGER NOT NULL)''',
        '''CREATE TABLE IF NOT EXISTS fz_erased_member_ids(
             hash TEXT PRIMARY KEY,created INTEGER NOT NULL)''',
    ):
        db.execute(statement)


def is_erased_member(db, member_id):
    return bool(isinstance(member_id, str) and _exists(db, 'fz_erased_member_ids')
                and db.execute('SELECT 1 FROM fz_erased_member_ids WHERE hash=?', (_hash(member_id),)).fetchone())


def is_erased_web_payment(db, provider, kind, reference):
    """For a checkout intent, pass kind='intent'; only its digest is stored."""
    if provider not in _WEB_PROVIDERS or not isinstance(reference, (str, int)) or isinstance(reference, bool):
        return False
    reference = str(reference)
    if not 1 <= len(reference) <= 512:
        return False
    if kind == 'intent':
        kind, reference = 'intent_hash', _hash(reference)
    return bool(kind in _WEB_KINDS and _exists(db, 'fz_erased_web_payments')
                and db.execute('''SELECT 1 FROM fz_erased_web_payments
                                  WHERE provider=? AND kind=? AND reference=?''',
                               (provider, kind, reference)).fetchone())


def _event_references(provider, event):
    if not isinstance(event, dict):
        return []
    data = event.get('data') if isinstance(event.get('data'), dict) else event
    result = []
    if provider.startswith('paddle_'):
        if event.get('event_id'):
            result.append(('event', event['event_id']))
        value = data.get('id')
        if isinstance(value, str):
            if value.startswith('txn_'):
                result.append(('transaction', value))
            elif value.startswith('sub_'):
                result.append(('subscription', value))
        result.extend((kind, data.get(key)) for key, kind in
                      (('transaction_id', 'transaction'), ('subscription_id', 'subscription')))
        custom = data.get('custom_data')
        if isinstance(custom, dict):
            result.append(('intent', custom.get('findzia_intent')))
    elif provider.startswith('myfatoorah_'):
        data = event.get('Data') if isinstance(event.get('Data'), dict) else data
        for field in ('Invoice', 'ReferencedInvoice'):
            invoice = data.get(field)
            if isinstance(invoice, dict):
                result.append(('invoice', invoice.get('Id')))
                result.append(('intent', invoice.get('ExternalIdentifier')))
    return result


def web_event_is_erased(db, provider, event):
    """Call after signature verification, before inbox storage and processing.

    Also accepts an authoritative Paddle transaction/subscription object. It
    matches only server-owned payment references, never email/custom member IDs.
    """
    if provider not in _WEB_PROVIDERS:
        return False
    return any(is_erased_web_payment(db, provider, kind, value)
               for kind, value in _event_references(provider, event))


def _remember_web(db, provider, kind, reference, now):
    if reference in (None, ''):
        return 0
    reference = str(reference)
    if kind == 'intent':
        kind, reference = 'intent_hash', _hash(reference)
    if provider not in _WEB_PROVIDERS or kind not in _WEB_KINDS or not 1 <= len(reference) <= 512:
        raise ValueError('invalid_erasure_payment_reference')
    return db.execute('INSERT OR IGNORE INTO fz_erased_web_payments VALUES(?,?,?,?)',
                      (provider, kind, reference, now)).rowcount


def _delete_targets(db, table, column='member'):
    if _exists(db, table):
        return db.execute(f'DELETE FROM {table} WHERE {column} IN (SELECT id FROM {_TARGETS})').rowcount
    return 0


def _preserve_transferred_grants(db):
    """A guest's grant may now belong to an account outside this deletion."""
    migrated = 0
    if not _exists(db, 'fz_credit_grants'):
        return migrated
    if _exists(db, 'fz_credit_requests'):
        rows = db.execute(f'''SELECT r.member,r.request,g.member AS new_owner
            FROM fz_credit_requests r JOIN fz_credit_grants g ON g.id=r.grant_id
            WHERE r.member IN (SELECT id FROM {_TARGETS})
              AND g.member NOT IN (SELECT id FROM {_TARGETS})''').fetchall()
        for row in rows:
            collision = db.execute('SELECT 1 FROM fz_credit_requests WHERE member=? AND request=?',
                                   (row['new_owner'], row['request'])).fetchone()
            if collision:
                raise ValueError('erasure_transferred_request_conflict')
        for row in rows:
            db.execute('UPDATE fz_credit_requests SET member=? WHERE member=? AND request=?',
                       (row['new_owner'], row['member'], row['request']))
            migrated += 1
    if _exists(db, 'fz_space_allocations'):
        rows = db.execute(f'''SELECT a.member,a.request,a.grant_id,g.member AS new_owner
            FROM fz_space_allocations a JOIN fz_credit_grants g ON g.id=a.grant_id
            WHERE a.member IN (SELECT id FROM {_TARGETS})
              AND g.member NOT IN (SELECT id FROM {_TARGETS})''').fetchall()
        for row in rows:
            if db.execute('SELECT 1 FROM fz_space_allocations WHERE member=? AND request=? AND grant_id=?',
                          (row['new_owner'], row['request'], row['grant_id'])).fetchone():
                raise ValueError('erasure_transferred_allocation_conflict')
        for row in rows:
            db.execute('UPDATE fz_space_allocations SET member=? WHERE member=? AND request=? AND grant_id=?',
                       (row['new_owner'], row['member'], row['request'], row['grant_id']))
    if _exists(db, 'fz_credit_ledger'):
        db.execute(f'''UPDATE fz_credit_ledger SET member=(
            SELECT g.member FROM fz_credit_grants g WHERE g.id=fz_credit_ledger.grant_id)
            WHERE member IN (SELECT id FROM {_TARGETS}) AND grant_id IN (
              SELECT id FROM fz_credit_grants WHERE member NOT IN (SELECT id FROM {_TARGETS}))''')
    return migrated


def _erase_apple(db, now):
    count = 0
    if _exists(db, 'fz_apple_accounts'):
        for row in db.execute(f'SELECT token FROM fz_apple_accounts WHERE member IN (SELECT id FROM {_TARGETS})').fetchall():
            db.execute('INSERT OR IGNORE INTO fz_erased_apple_tokens VALUES(?,?)', (_hash(row['token']), now))
    if _exists(db, 'fz_apple_transactions'):
        for row in db.execute(f'''SELECT environment,transaction_id,product FROM fz_apple_transactions
                                WHERE member IN (SELECT id FROM {_TARGETS})''').fetchall():
            count += db.execute('INSERT OR IGNORE INTO fz_erased_apple_transactions VALUES(?,?,?,?)',
                                (row['environment'], row['transaction_id'], row['product'], now)).rowcount
        _delete_targets(db, 'fz_apple_transactions')
    _delete_targets(db, 'fz_apple_accounts')
    return count


def _erase_web(db, now):
    count = 0
    # Capture recurring renewals too: not every renewal has a checkout row.
    # The current Paddle adapter stores events as txn:<provider transaction ID>.
    owned_grants = {r['id'] for r in db.execute(f'SELECT id FROM {_GRANTS}')}
    if _exists(db, 'fz_billing_events'):
        rows = db.execute('SELECT provider,event FROM fz_billing_events').fetchall()
        for row in rows:
            if (row['provider'] in _WEB_PROVIDERS and row['event'].startswith('txn:')
                    and _hash(row['provider'] + ':' + row['event'][4:]) in owned_grants):
                count += _remember_web(db, row['provider'], 'transaction', row['event'][4:], now)
                count += _remember_web(db, row['provider'], 'billing_event', row['event'], now)
                db.execute('DELETE FROM fz_billing_events WHERE provider=? AND event=?', (row['provider'], row['event']))
    if _exists(db, 'fz_subscriptions'):
        for row in db.execute(f'SELECT provider,subscription FROM fz_subscriptions WHERE member IN (SELECT id FROM {_TARGETS})').fetchall():
            if row['provider'] in _WEB_PROVIDERS:
                kind = 'subscription' if row['subscription'].startswith('sub_') else 'transaction'
                count += _remember_web(db, row['provider'], kind, row['subscription'], now)
    for prefix, provider in _PADDLE:
        subscriptions = set()
        if _exists(db, prefix + 'checkout'):
            rows = db.execute(f'SELECT intent,txn FROM {prefix}checkout WHERE member IN (SELECT id FROM {_TARGETS})').fetchall()
            for row in rows:
                count += _remember_web(db, provider, 'intent', row['intent'], now)
                count += _remember_web(db, provider, 'transaction', row['txn'], now)
                if row['txn'] and _exists(db, 'fz_billing_events'):
                    event = 'txn:' + row['txn']
                    count += _remember_web(db, provider, 'billing_event', event, now)
                    db.execute('DELETE FROM fz_billing_events WHERE provider=? AND event=?', (provider, event))
        if _exists(db, prefix + 'subscription'):
            for row in db.execute(f'SELECT id FROM {prefix}subscription WHERE member IN (SELECT id FROM {_TARGETS})').fetchall():
                subscriptions.add(row['id'])
                count += _remember_web(db, provider, 'subscription', row['id'], now)
        if _exists(db, prefix + 'payment_update'):
            for row in db.execute(f'SELECT txn,subscription FROM {prefix}payment_update WHERE member IN (SELECT id FROM {_TARGETS})').fetchall():
                count += _remember_web(db, provider, 'transaction', row['txn'], now)
                count += _remember_web(db, provider, 'subscription', row['subscription'], now)
                subscriptions.add(row['subscription'])
        if _exists(db, prefix + 'inbox'):
            for row in db.execute(f'SELECT event,payload FROM {prefix}inbox').fetchall():
                try:
                    event = json.loads(row['payload'])
                except (ValueError, TypeError, RecursionError):
                    continue  # Never guess ownership from corrupt or unrelated data.
                if web_event_is_erased(db, provider, event):
                    count += _remember_web(db, provider, 'event', row['event'], now)
                    db.execute(f'DELETE FROM {prefix}inbox WHERE event=?', (row['event'],))
        if _exists(db, prefix + 'manage_lock'):
            for resource in subscriptions:
                db.execute(f'DELETE FROM {prefix}manage_lock WHERE resource=?', (resource,))
        for suffix in ('payment_update', 'checkout_lock', 'checkout', 'subscription'):
            _delete_targets(db, prefix + suffix)
    if _exists(db, 'fz_mf_orders'):
        orders = db.execute(f'SELECT intent,invoice,mode FROM fz_mf_orders WHERE member IN (SELECT id FROM {_TARGETS})').fetchall()
        for row in orders:
            provider = 'myfatoorah_' + row['mode']
            count += _remember_web(db, provider, 'intent', row['intent'], now)
            count += _remember_web(db, provider, 'invoice', row['invoice'], now)
            for table in ('fz_mf_sessions', 'fz_mf_reviews'):
                if _exists(db, table):
                    db.execute(f'DELETE FROM {table} WHERE intent=?', (row['intent'],))
            if _exists(db, 'fz_mf_session_reviews'):
                db.execute('DELETE FROM fz_mf_session_reviews WHERE intent=? OR previous_intent=?',
                           (row['intent'], row['intent']))
            if _exists(db, 'fz_mf_jobs') and row['invoice']:
                db.execute('DELETE FROM fz_mf_jobs WHERE mode=? AND invoice=?', (row['mode'], row['invoice']))
        _delete_targets(db, 'fz_mf_orders')
    _delete_targets(db, 'fz_mf_apple_windows')
    # fz_mf_refunds already contains only (mode, invoice); retain its refund guard.
    _delete_targets(db, 'fz_checkout_creation_lock')
    return count


def erase_members(db, member_ids, now):
    """Erase exactly these members; caller must own BEGIN IMMEDIATE/rollback.

    Return counts only. The caller independently handles remote work, journal
    files, subscriptions, and new mutations blocked by fz_erasing_members.
    """
    if not db.in_transaction:
        raise ValueError('erasure_requires_transaction')
    if (not isinstance(member_ids, (list, tuple, set, frozenset)) or not member_ids
            or len(member_ids) > 10_000 or type(now) is not int or now <= 0
            or any(not isinstance(m, str) or not 1 <= len(m) <= 200 for m in member_ids)):
        raise ValueError('invalid_erasure_targets')
    targets = sorted(set(member_ids))
    if db.execute("SELECT 1 FROM sqlite_temp_master WHERE name IN ('fz_erasure_targets','fz_erasure_grants')").fetchone():
        raise ValueError('erasure_already_in_progress')
    db.execute('CREATE TEMP TABLE fz_erasure_targets(id TEXT PRIMARY KEY)')
    db.execute('CREATE TEMP TABLE fz_erasure_grants(id TEXT PRIMARY KEY)')
    try:
        db.executemany(f'INSERT INTO {_TARGETS} VALUES(?)', ((m,) for m in targets))
        if _exists(db, 'fz_credit_grants'):
            db.execute(f'INSERT INTO {_GRANTS} SELECT id FROM fz_credit_grants WHERE member IN (SELECT id FROM {_TARGETS})')
        if _exists(db, 'fz_credit_requests'):
            active = db.execute(f'''SELECT 1 FROM fz_credit_requests WHERE state='reserved'
                AND (member IN (SELECT id FROM {_TARGETS}) OR grant_id IN (SELECT id FROM {_GRANTS})) LIMIT 1''').fetchone()
            if active:
                raise ValueError('erasure_active_credit_request')
        initialize_erasure_tables(db)
        for member in targets:
            db.execute('INSERT OR IGNORE INTO fz_erased_member_ids VALUES(?,?)', (_hash(member), now))
            ReviewAccess.disable_for_member(db, member)
        if _exists(db, 'fz_trial_claims'):
            db.execute(f'''INSERT OR IGNORE INTO fz_erased_trial_devices
                SELECT device,? FROM fz_trial_claims WHERE member IN (SELECT id FROM {_TARGETS})''', (now,))
        if _exists(db, 'fz_guests'):
            db.execute(f'''INSERT OR IGNORE INTO fz_erased_trial_devices
                SELECT device,? FROM fz_guests WHERE member IN (SELECT id FROM {_TARGETS})
                   OR linked_member IN (SELECT id FROM {_TARGETS})''', (now,))
        migrated = _preserve_transferred_grants(db)
        apple = _erase_apple(db, now)
        web = _erase_web(db, now)
        for table in ('fz_space_allocations', 'fz_credit_ledger', 'fz_credit_requests'):
            if _exists(db, table):
                db.execute(f'''DELETE FROM {table} WHERE member IN (SELECT id FROM {_TARGETS})
                    OR grant_id IN (SELECT id FROM {_GRANTS})''')
        for table in ('fz_space_trial', 'fz_space_trial_overflow', 'fz_space_conversions'):
            if _exists(db, table):
                db.execute(f'DELETE FROM {table} WHERE grant_id IN (SELECT id FROM {_GRANTS})')
        for table in ('fz_credit_grants', 'fz_trial_claims', 'fz_helper_usage', 'fz_subscriptions',
                      'fz_provider_tokens', 'fz_sessions', 'fz_exchange'):
            _delete_targets(db, table)
        if _exists(db, 'fz_guests'):
            _delete_targets(db, 'fz_guests')
            # Do not erase an unrequested guest. Remove only its obsolete link.
            db.execute(f'UPDATE fz_guests SET linked_member=NULL WHERE linked_member IN (SELECT id FROM {_TARGETS})')
        removed = db.execute(f'DELETE FROM fz_members WHERE id IN (SELECT id FROM {_TARGETS})').rowcount
        _delete_targets(db, 'fz_erasing_members')
        return dict(members_removed=removed, transferred_requests_preserved=migrated,
                    apple_transaction_tombstones=apple, web_payment_tombstones=web)
    finally:
        db.execute('DROP TABLE temp.fz_erasure_grants')
        db.execute('DROP TABLE temp.fz_erasure_targets')
