"""Product labels and hierarchy are owned by the Marketplace, not the model."""
from collections import defaultdict
import json
from pathlib import Path

SOURCE = Path(__file__).parent / 'frontend/source'
TREE = json.loads((SOURCE / 'discover-topics.json').read_text(encoding='utf8'))
LAYOUT = json.loads((SOURCE / 'listing-layout.json').read_text(encoding='utf8'))


def walk(layout, prefix=''):
    for key, spec in layout.items():
        if isinstance(spec, str):
            spec = {'topic': spec}
        topic = spec['topic']
        node = {}
        if topic:
            branch = TREE
            for part in topic.split('.'):
                node = branch[part]
                branch = node.get('children', {})
        node = {**node, **spec}
        path = prefix + key
        yield path, (node['en'], node['ar'], node['query'])
        children = spec.get('children')
        if children is None:
            children = {k: topic+'.'+k for k in node.get('children', {})}
        yield from walk(children, path+'.')


NODES = dict(walk(LAYOUT))
CODES = {str(i): p for i, p in enumerate(NODES, 1)}
BY_QUERY = defaultdict(list)
BY_NAME = defaultdict(list)
for path, (en, ar, query) in NODES.items():
    BY_QUERY[query.casefold()].append(path)
    for name in (en, ar):
        BY_NAME[name.casefold()].append(path)

GUIDE = """For products use only the following Marketplace tree. Indentation means parent/child.
Return market_code as the numeric string preceding the most specific supported category.
If a product fits only the parent, select the parent. Do not guess attributes or create new
categories. Use "0" for non-products, unusable photos, non-approval or no suitable category.
""" + '\n'.join(' '*p.count('.') + code + ' ' + NODES[p][0] for code, p in CODES.items())
CODE_SCHEMA = {'type':'STRING'}


def selected(result):
    code = result.get('market_code')
    return CODES.get(str(code), '') if type(code) in (str, int) else ''


def labels(path):
    if path not in NODES:
        return ('', '', '', '')
    return NODES[path.split('.')[0]][:2] + NODES[path][:2]


def legacy_path(row):
    # Backfill only unambiguous bilingual labels. Reclassify ambiguous ones normally.
    def matching(a, b):
        sets = [set(BY_NAME.get(row[k].strip().casefold(), ())) for k in (a,b) if row[k].strip()]
        return set.intersection(*sets) if sets else set()
    options = matching('category_en', 'category_ar')
    roots = matching('section_en', 'section_ar')
    if roots:
        options = {p for p in options if any(p == r or p.startswith(r+'.') for r in roots)}
    return next(iter(options)) if len(options)==1 else ''


def terms(path):
    while path:
        yield from NODES[path][:2]
        path = path.rpartition('.')[0]
