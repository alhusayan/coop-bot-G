"""Add approved first-party offers inside the site's existing search admission."""
import asyncio
import base64
import json
import sqlite3

from findzia_listings import product_card
from findzia_discover import demand


def _cards(store, query, country, lang, image):
    if store is None or not store.ready:
        return []
    if not image:
        demand.record(store, country, query)
    rows = store.find('product', country, query, photo=base64.b64decode(image) if image else None)
    if rows and hasattr(store, 'localized'):
        try:
            store.localized(rows, lang)
        except sqlite3.Error:
            pass  # The approved original remains usable if translation storage is busy.
    return [product_card(row, lang) for row in rows]


def _identity(data):
    if not isinstance(data,dict):
        return ''
    text=data.get('query')
    return text.strip()[:180] if isinstance(text,str) else ''


def _extend(cards, additional):
    urls={card['url'] for card in cards}
    return [card for card in additional if card['url'] not in urls][:max(0,12-len(cards))]


def ranked(data):
    # Keep the provider order within a tier and leave explicit scope tabs intact.
    if not isinstance(data, dict) or data.get('type') in ('recommendations', 'options'):
        return data
    def priority(row):
        if not isinstance(row, dict):
            return 2
        if row.get('source') == 'findzia_listing':
            return 0
        return 1 if (row.get('market_scope') or row.get('market') or row.get('result_group')) == 'local' else 2
    out = dict(data)
    for key in ('results', 'all_results', 'items', 'similar_results', 'local_results'):
        if isinstance(data.get(key), list):
            out[key] = sorted(data[key], key=priority)
    return out


def merge(data, cards):
    data = ranked(data)
    if not cards or not isinstance(data, dict) or data.get('type') in ('recommendations', 'options'):
        return data
    combined = dict(data)
    def prepend(rows):
        keys = {r.get('url') for r in rows if isinstance(r, dict)}
        return [r for r in cards if r['url'] not in keys] + rows
    for field in ('results', 'all_results', 'local_results', 'similar_results'):
        if isinstance(data.get(field), list):
            combined[field] = prepend(data[field])
    if 'results' not in combined and 'event' not in data:
        combined['results'] = list(cards)
    combined['count'] = max(len(combined.get('results') or []), int(data.get('count') or 0) + len(cards))
    for group in ('local','similar'):
        if group + '_count' in data:
            combined[group + '_count'] = int(data[group + '_count'] or 0) + len(cards)
    if isinstance(data.get('display_sections'), list):
        combined['display_sections'] = [dict(s, count=s.get('count',0)+len(cards)) if s.get('id')=='local' else s for s in data['display_sections']]
    if isinstance(data.get('result_sections'), list):
        combined['result_sections'] = [merge(s, cards) if s.get('id')=='similar' else s for s in data['result_sections']]
    if isinstance(data.get('classification_matrix'), dict):
        matrix = data['classification_matrix']
        combined['classification_matrix'] = {**matrix, 'similar_local': prepend(matrix.get('similar_local',[]))}
    if data.get('ok') is False or data.get('error'):
        combined.update(ok=True, partial=True, type='results')
        combined.pop('error', None)
    combined.pop('shopper_empty_message', None)
    return combined


async def add_results(store, result, query, country, lang, image=''):
    cards = await asyncio.to_thread(_cards, store, query, country, lang, image)
    if image and _identity(result):
        matched=await asyncio.to_thread(_cards,store,_identity(result),country,lang,'')
        cards.extend(_extend(cards,matched))
    return merge(result, cards)


def line(event):
    return json.dumps(event, ensure_ascii=False, separators=(',', ':')).encode() + b'\n'


async def supplement(source, store, query, country, lang, image):
    lookup = asyncio.create_task(asyncio.to_thread(_cards, store, query, country, lang, image))
    cards, tasks, pending = [], [lookup], [lookup]
    identified=False
    try:
        async for chunk in source:
            # The image stream emits the recognized product as a query event.
            # Search the local index once, in addition to the near-identical photo check.
            for raw in chunk.splitlines(keepends=True):
                if not raw.strip():
                    yield raw
                    continue
                try:
                    event=json.loads(raw)
                except (ValueError,TypeError):
                    yield raw
                    continue
                if not isinstance(event,dict):
                    yield raw
                    continue
                kind=event.get('event')
                if image and not identified and kind=='query' and _identity(event):
                    identified=True
                    task=asyncio.create_task(asyncio.to_thread(_cards,store,_identity(event),country,lang,''))
                    tasks.append(task)
                    pending.append(task)
                for task in list(pending):
                    if task.done() or kind in ('done','error'):
                        pending.remove(task)
                        for card in _extend(cards,await task):
                            cards.append(card)
                            yield line({'event':'result','market':'local','item':card})
                if not cards:
                    yield line(ranked(event)) if kind in ('snapshot', 'done') else raw
                elif kind in ('snapshot', 'done'):
                    yield line(merge(event, cards))
                elif kind == 'error' and not event.get('recoverable'):
                    yield line(merge({'event': 'done', 'ok': True, 'partial': True}, cards))
                    return
                else:
                    yield raw
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        if hasattr(source, 'aclose'):
            await source.aclose()


def add_stream(store, response, query, country, lang, image=''):
    if store is not None and store.ready and response.status_code == 200:
        response.body_iterator = supplement(response.body_iterator, store, query, country, lang, image)
    return response
