"""Add approved first-party offers inside the site's existing search admission."""
import asyncio
import base64
import json

from findzia_listings import product_card


def _cards(store, query, country, lang, image):
    if store is None or not store.ready:
        return []
    rows = store.find('product', country, query, photo=base64.b64decode(image) if image else None)
    return [product_card(row, lang) for row in rows]


def merge(data, cards):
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
    return merge(result, cards)


def line(event):
    return json.dumps(event, ensure_ascii=False, separators=(',', ':')).encode() + b'\n'


async def supplement(source, store, query, country, lang, image):
    lookup = asyncio.create_task(asyncio.to_thread(_cards, store, query, country, lang, image))
    cards, sent = [], False
    try:
        async for chunk in source:
            if not sent and not lookup.done():
                # Forward setup immediately. Never let an empty terminal event outrun the local lookup.
                if b'"done"' not in (chunk.encode() if isinstance(chunk, str) else chunk) and b'"error"' not in (chunk.encode() if isinstance(chunk, str) else chunk):
                    yield chunk
                    continue
            if not sent:
                cards = await lookup
                for card in cards:
                    yield line({'event': 'result', 'market': 'local', 'item': card})
                sent = True
            if not cards:
                yield chunk
                continue
            # The search and catalog generators hand off complete NDJSON records.
            for raw in chunk.splitlines(keepends=True):
                event = json.loads(raw)
                kind = event.get('event')
                if kind in ('snapshot', 'done'):
                    yield line(merge(event, cards))
                elif kind == 'error' and not event.get('recoverable'):
                    yield line(merge({'event': 'done', 'ok': True, 'partial': True}, cards))
                    return
                else:
                    yield raw
    finally:
        if not lookup.done():
            lookup.cancel()
        await asyncio.gather(lookup, return_exceptions=True)
        if hasattr(source, 'aclose'):
            await source.aclose()


def add_stream(store, response, query, country, lang, image=''):
    if store is not None and store.ready and response.status_code == 200:
        response.body_iterator = supplement(response.body_iterator, store, query, country, lang, image)
    return response
