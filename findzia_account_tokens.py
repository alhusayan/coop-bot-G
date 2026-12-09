"""Encrypted provider credentials used only to revoke authorization at erasure."""
import json
import time
from cryptography.fernet import Fernet, InvalidToken

def data_cipher(value):
    try:
        return Fernet(value.encode()) if isinstance(value, str) and value else None
    except (ValueError, TypeError):
        return None

def remember_apple_token(db, member, payload, cipher):
    if cipher is None or not isinstance(payload, dict):
        return
    token = payload.get('refresh_token') or payload.get('access_token')
    if not isinstance(token, str) or not 1 <= len(token) <= 20000:
        return
    hint = 'refresh_token' if payload.get('refresh_token') else 'access_token'
    value = cipher.encrypt(json.dumps({'token': token, 'hint': hint}).encode()).decode()
    db.execute('INSERT INTO fz_provider_tokens VALUES(?,?,?) '
               'ON CONFLICT(member) DO UPDATE SET encrypted=excluded.encrypted,updated=excluded.updated',
               (member, value, int(time.time())))

def open_apple_token(db, member, cipher):
    if cipher is None:
        return None
    row = db.execute('SELECT encrypted FROM fz_provider_tokens WHERE member=?', (member,)).fetchone()
    if not row:
        return None
    try:
        value = json.loads(cipher.decrypt(row['encrypted'].encode()))
        if (isinstance(value, dict) and isinstance(value.get('token'), str)
                and value.get('hint') in ('refresh_token', 'access_token')):
            return value
    except (InvalidToken, ValueError, TypeError, UnicodeError):
        pass
    return None
