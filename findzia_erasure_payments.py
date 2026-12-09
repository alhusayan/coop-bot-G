"""Settle chargeable web checkouts before erasing their ownership mappings.

The caller has already fenced every member. Provider calls run outside SQLite
transactions; this function never creates a payment, refunds money, or grants
credits. Unknown outcomes remain recoverable and block final account erasure.
"""
import re
import time
from types import SimpleNamespace

from fastapi import HTTPException

from findzia_billing import fingerprint
from findzia_erasure_store import _event_references, _remember_web, web_event_is_erased
from findzia_plans import BY_ID


PENDING = 'account_deletion_payment_pending'
_PADDLE = (('fz_paddle_', 'paddle_sandbox'), ('fz_paddle_live_', 'paddle_live'))


def _pending():
    raise HTTPException(503, PENDING)


def discard_erased_web_event(db, provider, event):
    """Reject verified erased-owner events inside the caller's write txn.

    Carry forward only minimal reference tombstones. A late renewal may first
    be recognized by its erased subscription, while a later adjustment supplies
    just that renewal's transaction ID. Neither payload may recreate PII.
    """
    if not web_event_is_erased(db, provider, event):
        return False
    if not db.in_transaction:
        raise ValueError('erasure_event_write_transaction_required')
    now = int(time.time())
    for kind, reference in _event_references(provider, event):
        if isinstance(reference, (str, int)) and not isinstance(reference, bool) and 1 <= len(str(reference)) <= 512:
            _remember_web(db, provider, kind, reference, now)
    return True


def _tables(db):
    return {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def _snapshot(accounts, members):
    """Serialize admission checks with account fencing and checkout creation."""
    marks = ','.join('?' for _ in members)
    now = int(time.time())
    with accounts.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        tables = _tables(db)
        for member in members:
            if (not db.execute('SELECT 1 FROM fz_members WHERE id=?', (member,)).fetchone()
                or not db.execute('SELECT 1 FROM fz_erasing_members WHERE member=?', (member,)).fetchone()):
                _pending()
        if 'fz_checkout_creation_lock' in tables and db.execute(
                f'SELECT 1 FROM fz_checkout_creation_lock WHERE member IN ({marks}) AND expires>?',
                (*members, now)).fetchone():
            _pending()
        result = {'paddle': [], 'payment_updates': [], 'myfatoorah': []}
        for prefix, provider in _PADDLE:
            resources = set()
            if prefix + 'checkout_lock' in tables and db.execute(
                    f'SELECT 1 FROM {prefix}checkout_lock WHERE member IN ({marks}) AND expires>?',
                    (*members, now)).fetchone():
                _pending()
            if prefix + 'checkout' in tables:
                rows = db.execute(f'SELECT * FROM {prefix}checkout WHERE member IN ({marks})', members).fetchall()
                result['paddle'].extend((provider, prefix, dict(r)) for r in rows)
                resources.update(r['txn'] for r in rows if r['txn'])
            if prefix + 'subscription' in tables:
                resources.update(r[0] for r in db.execute(
                    f'SELECT id FROM {prefix}subscription WHERE member IN ({marks})', members))
            if prefix + 'payment_update' in tables:
                rows = db.execute(f'''SELECT u.*,s.customer FROM {prefix}payment_update u
                    LEFT JOIN {prefix}subscription s ON s.id=u.subscription AND s.member=u.member
                    WHERE u.member IN ({marks})''', members).fetchall()
                result['payment_updates'].extend((provider, prefix, dict(r)) for r in rows)
                resources.update(r['txn'] for r in rows)
                resources.update(r['subscription'] for r in rows)
            if prefix + 'manage_lock' in tables:
                for lock in db.execute(f'SELECT resource FROM {prefix}manage_lock WHERE expires>?', (now,)):
                    resource = lock['resource']
                    owned_grant = (resource.startswith('txn_') and 'fz_credit_grants' in tables
                        and db.execute(f'SELECT 1 FROM fz_credit_grants WHERE id=? AND member IN ({marks})',
                                       (fingerprint(provider + ':' + resource), *members)).fetchone())
                    if resource in resources or owned_grant:
                        _pending()
        if 'fz_mf_orders' in tables:
            result['myfatoorah'] = [dict(r) for r in db.execute(f'''SELECT o.*,s.session,s.payment
                FROM fz_mf_orders o LEFT JOIN fz_mf_sessions s ON s.intent=o.intent
                WHERE o.member IN ({marks})''', members)]
    return result


def _gateway(gateways, provider):
    service = gateways.get(provider)
    if not service or not service.key or service.provider != provider:
        _pending()
    return service


def _paddle_checkout(service, prefix, row):
    # These states are written only after confirmed provider outcomes. Monthly
    # completion and its subscription mapping are committed together.
    if row['state'] in ('completed', 'canceled', 'rejected', 'not_created'):
        return
    tid = row['txn']
    if not isinstance(tid, str) or not re.fullmatch(r'txn_[a-z0-9]{26}', tid):
        _pending()  # No age/TTL can establish that a timed-out POST did not run.
    txn = service.api('GET', '/transactions/' + tid)
    items = txn.get('items') or []
    if (txn.get('id') != tid or txn.get('origin') != 'api'
        or txn.get('collection_mode') != 'automatic' or txn.get('currency_code') != 'USD'
        or (txn.get('custom_data') or {}).get('findzia_intent') != row['intent']
        or len(items) != 1 or items[0].get('quantity') != 1
        or items[0].get('price', {}).get('id') != service.prices.get(row['plan'])):
        _pending()
    status = txn.get('status')
    if status not in ('completed', 'canceled'):
        payments = txn.get('payments')
        if (status not in ('draft', 'ready') or not isinstance(payments, list)
            or any(not isinstance(p, dict) or p.get('status') not in ('error', 'canceled', 'dropped') for p in payments)):
            _pending()
        # Official Paddle transaction update API supports this cancellation.
        # Processing/authorized payments and subscription-origin transactions
        # are deliberately excluded. A timeout is never cancellation evidence.
        canceled = service.api('PATCH', '/transactions/' + tid, {'status': 'canceled'})
        if canceled.get('id') != tid or canceled.get('status') != 'canceled':
            _pending()
        status = 'canceled'
    subscription = None
    if status == 'completed' and BY_ID[row['plan']]['interval'] == 'month':
        sid, customer = txn.get('subscription_id'), txn.get('customer_id')
        if (not isinstance(sid, str) or not re.fullmatch(r'sub_[a-z0-9]{26}', sid)
            or not isinstance(customer, str) or not re.fullmatch(r'ctm_[a-z0-9]{26}', customer)):
            _pending()
        subscription = (sid, customer)
    with service.accounts.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        current = db.execute(f'SELECT member,txn FROM {prefix}checkout WHERE intent=?', (row['intent'],)).fetchone()
        if not current or current['member'] != row['member'] or current['txn'] != tid:
            _pending()
        if not db.execute('SELECT 1 FROM fz_erasing_members WHERE member=?', (row['member'],)).fetchone():
            _pending()
        if subscription:
            sid, customer = subscription
            old = db.execute(f'SELECT member,customer FROM {prefix}subscription WHERE id=?', (sid,)).fetchone()
            if old and (old['member'] != row['member'] or old['customer'] != customer):
                _pending()
            # Preserve the mapping so the caller can confirm immediate
            # subscription cancellation before removing this account.
            db.execute(f'INSERT OR IGNORE INTO {prefix}subscription VALUES(?,?,?,?,?,0)',
                       (sid, row['member'], customer, row['plan'], 'active'))
        db.execute(f'UPDATE {prefix}checkout SET state=? WHERE intent=?', (status, row['intent']))


def _paddle_update(service, row):
    tid = row['txn']
    if not re.fullmatch(r'txn_[a-z0-9]{26}', tid) or not row['customer']:
        _pending()
    txn = service.api('GET', '/transactions/' + tid)
    if (txn.get('id') != tid or txn.get('subscription_id') != row['subscription']
        or txn.get('customer_id') != row['customer']):
        _pending()
    if txn.get('status') in ('completed', 'canceled'):
        return
    # Automatic past-due renewals and subscription_* origins cannot be
    # canceled by PATCH. The caller retains these mappings for resolution.
    _pending()


def _myfatoorah(service, row):
    if row['state'] in ('paid', 'refunded'):
        return
    if not row['invoice']:
        if row['state'] in ('session_creating', 'session_ready', 'canceled') and not row['payment']:
            # COLLECT_DETAILS creates only a form; charging requires a new
            # active-account check under BEGIN IMMEDIATE in complete_session.
            with service.accounts.connect() as db:
                db.execute('BEGIN IMMEDIATE')
                changed = db.execute("""UPDATE fz_mf_orders SET state='canceled'
                    WHERE intent=? AND member=? AND invoice IS NULL
                    AND state IN ('session_creating','session_ready','canceled')
                    AND NOT EXISTS (SELECT 1 FROM fz_mf_sessions s WHERE s.intent=fz_mf_orders.intent AND s.payment IS NOT NULL)""",
                    (row['intent'], row['member'])).rowcount
                if not changed:
                    _pending()
            return
        if row['state'] != 'session_processing' or not row['session']:
            _pending()
        # Recover an already submitted charge using a read only. Absence of a
        # result does not prove a request failed and must keep deletion pending.
        from findzia_myfatoorah import identifier
        data = service.api('GET', '/v3/sessions/' + identifier(row['session']))
        result = data.get('TransactionResult') or {}
        invoice = identifier(str((result.get('Invoice') or {}).get('Id') or ''))
        payment = identifier((result.get('Transaction') or {}).get('PaymentId'))
        with service.accounts.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            updated = db.execute("""UPDATE fz_mf_orders SET invoice=?,state='pending'
                WHERE intent=? AND member=? AND state='session_processing' AND invoice IS NULL""",
                (invoice, row['intent'], row['member'])).rowcount
            if not updated:
                _pending()
            db.execute('UPDATE fz_mf_sessions SET payment=? WHERE intent=?', (payment, row['intent']))
        row = dict(row, invoice=invoice, payment=payment, state='pending')
    snapshot = service.invoice_snapshot(row['invoice'])
    invoice, transactions = snapshot.get('Invoice') or {}, snapshot.get('Transactions')
    if str(invoice.get('Id')) != row['invoice'] or not isinstance(transactions, list):
        _pending()
    status = invoice.get('Status')
    if status == 'PAID' and any(isinstance(t, dict) and t.get('Status') == 'SUCCESS' for t in transactions):
        state = 'paid'
    elif (status in ('CANCELED', 'CANCELLED', 'EXPIRED')
          and all(isinstance(t, dict) and t.get('Status') in ('FAILED', 'CANCELED', 'CANCELLED') for t in transactions)):
        state = 'expired' if status == 'EXPIRED' else 'canceled'
    else:
        # MyFatoorah documents no generic unpaid-invoice cancellation API.
        # PENDING can contain failed attempts yet remain chargeable in a tab.
        # Local abandoned/failed labels, PaymentExpiry, and a no-transactions
        # response are not authoritative proof that it can no longer charge.
        _pending()
    with service.accounts.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        current = db.execute('SELECT member,invoice FROM fz_mf_orders WHERE intent=?', (row['intent'],)).fetchone()
        if not current or current['member'] != row['member'] or current['invoice'] != row['invoice']:
            _pending()
        if not db.execute('SELECT 1 FROM fz_erasing_members WHERE member=?', (row['member'],)).fetchone():
            _pending()
        db.execute("UPDATE fz_mf_orders SET state=? WHERE intent=? AND state NOT IN ('paid','refunded')",
                   (state, row['intent']))


def prepare_payment_erasure(app, member_ids):
    """Synchronous pre-erasure barrier; raises HTTP 503 while payments are open.

    Call after durable member fencing, before subscription cancellation, Spaces
    erasure, or erase_members(). Keep the deletion pending on every failure.
    """
    members = sorted(set(member_ids))
    if not members or len(members) > 256 or any(not isinstance(x, str) or not x for x in members):
        _pending()
    credits = app.state.findzia_credits
    accounts = credits.accounts
    gateways = dict(getattr(credits, '_payment_gateways', {}))
    for name in ('findzia_paddle', 'findzia_myfatoorah'):
        service = getattr(app.state, name, None)
        if service:
            gateways[service.provider] = service
    deadline = time.monotonic() + 60
    try:
        rows = _snapshot(accounts, members)
        for provider, prefix, row in rows['paddle']:
            if row['state'] in ('completed', 'canceled', 'rejected', 'not_created'):
                continue
            if time.monotonic() >= deadline:
                _pending()
            _paddle_checkout(_gateway(gateways, provider), prefix, row)
        for provider, prefix, row in rows['payment_updates']:
            if time.monotonic() >= deadline:
                _pending()
            _paddle_update(_gateway(gateways, provider), row)
        for row in rows['myfatoorah']:
            if row['state'] in ('paid', 'refunded'):
                continue
            if time.monotonic() >= deadline:
                _pending()
            if (not row['invoice'] and not row['payment']
                and row['state'] in ('session_creating', 'session_ready', 'canceled')):
                # This local form invalidation needs no configured payment key.
                _myfatoorah(SimpleNamespace(accounts=accounts), row)
            else:
                _myfatoorah(_gateway(gateways, 'myfatoorah_' + row['mode']), row)
        _snapshot(accounts, members)
    except Exception:
        # No raw provider payload, personal data, or credentials in diagnostics.
        # The caller retries with the original mappings and admission fence.
        raise HTTPException(503, PENDING) from None
    return {'ok': True}
