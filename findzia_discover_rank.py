"""Per-market demand from submitted product searches. Only catalog vocabulary is counted.

The rollup never contains submitted phrases, user identifiers or provider results.
No database queries are required to expand a category in the UI.
"""
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path
import sqlite3
import time

from findzia_merchant_catalog import tokens

# Synonyms that don't appear in the navigation copy.
SYNONYMS = {
    'شناط': 'bag', 'شنط': 'bag', 'حقائب': 'bag', 'سنيكرز': 'sneakers', 'sneaker': 'sneakers',
    'جوتي': 'shoe', 'جواتي': 'shoe', 'هواتف': 'phone', 'تلفون': 'phone',
    'ايربودز': 'airpods', 'سماعه': 'headphones', 'عطر': 'perfume',
    'لابتوبات': 'laptop', 'عربيه': 'car', 'اديداس': 'adidas', 'نايك': 'nike',
    'mens': 'men', 'womens': 'women', 'نسائي': 'women', 'رجالي': 'men',
    'جلديه': 'leather', 'جلد': 'leather', 'سامسونج': 'samsung',
    'لابتوب': 'laptop', 'سماعات': 'headphones', 'ايربودس': 'airpods',
    'ملابس': 'clothing', 'هودي': 'hoodie', 'كوتشي': 'sneakers', 'سنيكر': 'sneakers',
    'بلايستيشن': 'playstation', 'بليستيشن': 'playstation', 'ps5': 'playstation',
    'قهوه': 'coffee', 'اسبرسو': 'espresso', 'مكينه': 'machine', 'عطورات': 'perfume',
    'سفر': 'travel', 'نسائيه': 'women', 'رجاليه': 'men', 'لاسلكي': 'wireless',
    'جوردن': 'jordan', 'سامبا': 'samba', 'ايفون': 'iphone',
    'دريس': 'dresses', 'فستان': 'dresses', 'dress': 'dresses', 'تيشيرت': 'tees',
}
COMMON = set('new small large medium mini pro set use gear accessories wireless home kids women men '
             'black white red brown grey green blue pink steel gold wood size leather'.split())


def words(text):
    return {SYNONYMS.get(t, t) for t in tokens(text) if len(t) > 1}


def db_path(store):
    return Path(store.path).parent / 'findzia-discover-demand.sqlite3'


class Demand:
    def __init__(self, tree, facets):
        self.labels = {}
        self.paths = defaultdict(set)
        self.translation = {}
        self.vocab = {'airpods', 'airmax', 'jordan', 'samba', 'gazelle', 'ultraboost', 'dunk',
                      'yoga', 'galaxy', 'pixel', 'macbook', 'ipad', 'iphone', 'air', 'max'}

        def add(key, item):
            terms = words(item['en'])
            self.labels[key] = terms
            self.vocab.update(terms)
            arabic = words(item['ar'])
            if len(terms) == len(arabic) == 1:
                ar = next(iter(arabic))
                if not ar.isascii():
                    self.translation.setdefault(ar, next(iter(terms)))

        def visit(branch, prefix=''):
            for name, item in branch.items():
                path = prefix + name
                add(path, item)
                self.vocab.update(words(item['query']))
                for term in self.labels[path] - COMMON:
                    self.paths[term].add(path.split('.')[0])
                visit(item.get('children', {}), path + '.')
        visit(tree)
        # A top-level name still identifies its department when a sport also
        # lists e.g. watches, shoes or bags. Do not guess for shared leaf names.
        for root in tree:
            if len(self.labels[root]) == 1:
                term = next(iter(self.labels[root]))
                if term not in COMMON:
                    self.paths[term] = {root}
        for group, facet in facets.items():
            for name, item in facet['values'].items():
                add(group + ':' + name, item)
        for root, aliases in {
            'audio': 'airpods earbud headphone', 'shoes': 'jordan samba gazelle airmax ultraboost',
            'coffee': 'espresso coffee nespresso', 'phones': 'galaxy smartphone',
            'computers': 'laptop macbook desktop', 'clothing': 'hoodie tshirt jeans',
            'bag': 'backpack handbag tote', 'lighting': 'lamp chandelier',
        }.items():
            for term in aliases.split():
                self.vocab.add(term)
                self.paths[term] = {root}

    def known(self, text):
        return {self.translation.get(t, t) for t in words(text)} & self.vocab

    def record(self, store, country, text):
        if not text or not country or not getattr(store, 'path', None):
            return
        terms = self.known(str(text)[:180])
        if not terms:
            return
        # One vote per matched concept per submitted query, including parent sections.
        roots = {root for t in terms if len(self.paths.get(t, ())) == 1 for root in self.paths[t]}
        keys = terms | {'@'+root for root in roots}
        today = int(time.time() // 86400)
        try:
            with closing(sqlite3.connect(db_path(store), timeout=0.15)) as db, db:
                db.execute("""CREATE TABLE IF NOT EXISTS demand(
                    day INTEGER,market TEXT,term TEXT,n INTEGER,PRIMARY KEY(day,market,term))""")
                db.execute("DELETE FROM demand WHERE day <= ?", (today - 30,))
                db.executemany("""INSERT INTO demand VALUES(?,?,?,1)
                    ON CONFLICT(day,market,term) DO UPDATE SET n=n+1""",
                    [(today, str(country).upper(), t) for t in keys])
        except (sqlite3.Error, OSError):
            pass  # Product searches must work even if the counter is busy.

    def read(self, store, country):
        try:
            path = db_path(store)
            if path.is_file():
                with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro', uri=True, timeout=0.15)) as db:
                    return Counter(dict(db.execute("""SELECT term,SUM(n) FROM demand
                        WHERE market=? AND day>? GROUP BY term""", (country, int(time.time() // 86400) - 30))))
        except (sqlite3.Error, OSError):
            pass
        return Counter()

    def order(self, counts):
        def score(key):
            if '.' not in key and ':' not in key:
                return counts['@'+key]
            return min((counts[t] for t in self.labels[key]), default=0)
        return sorted((k for k in self.labels if score(k)), key=score, reverse=True)

    def rank(self, items, counts):
        if counts:
            def score(row):
                terms = self.known(row['title'] + ' ' + row['merchant'])
                return sum(counts[t] for t in terms)
            items.sort(key=score, reverse=True)  # Stable merchant relevance on a tie.
