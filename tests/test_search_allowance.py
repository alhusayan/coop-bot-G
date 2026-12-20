"""Check the web allowance against actual reservation and refund behavior."""
import sqlite3
import tempfile
import unittest
from uuid import uuid4

from findzia_billing import Credits, HTTPException


class TrialAccounts:
    available = True

    def __init__(self, directory):
        self.path = directory + '/trial.db'
        with self.connect() as db:
            db.execute('CREATE TABLE fz_members(id TEXT PRIMARY KEY)')
            db.execute("INSERT INTO fz_members VALUES('test')")

    def connect(self):
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        return db

    def require_active(self, db, member):
        assert db.execute('SELECT id FROM fz_members WHERE id=?', (member,)).fetchone()


class SearchAllowanceTest(unittest.TestCase):
    def test_web_allowance(self):
        for flexible in (True, False):
            with self.subTest(flexible=flexible), tempfile.TemporaryDirectory() as directory:
                accounts = TrialAccounts(directory)
                credits = Credits(accounts, {'FINDZIA_SPACES_PRICING_ENABLED': str(flexible)})
                credits.claim('test', uuid4().hex)
                routes = ['/api/search', '/api/services/search']
                for i in range(credits.trial_searches()):
                    self.assertEqual(credits.status('test')['searches_remaining'], credits.trial_searches()-i)
                    request = uuid4().hex
                    credits.reserve('test', request, routes[i % 2])
                    credits.finish('test', request, True)
                status = credits.status('test')
                self.assertEqual(status['remaining'], 3 if flexible else 0)
                self.assertEqual(status['searches_remaining'], 0)
                for route in routes:
                    with self.assertRaises(HTTPException) as error:
                        credits.reserve('test', uuid4().hex, route)
                    self.assertEqual(error.exception.status_code, 402)
                with accounts.connect() as db:
                    db.execute("INSERT INTO fz_credit_grants VALUES('qa','test','pack','space_qa',3,3,1,NULL,0)")
                available = 1 if flexible else 3
                self.assertEqual(credits.status('test')['searches_remaining'], available)
                request = uuid4().hex
                credits.reserve('test', request, routes[1])
                self.assertEqual(credits.status('test')['searches_remaining'], available-1)
                credits.finish('test', request, False)
                self.assertEqual(credits.status('test')['searches_remaining'], available)
