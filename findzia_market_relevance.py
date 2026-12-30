"""Relevance checks for AliExpress offers, before card translation or interleaving."""
import re

from findzia_merchant_catalog import tokens

# Map product names, not every adjective. For example, waterproof on its own
# does not make a phone pouch a match for a swimming pool cover.
_ALIASES = {
    'pool': 'pools مسبح مسابح للمسبح للمسابح',
    'accessory': 'accessories اكسسوارات ملحقات',
    'supply': 'supplies',
    'clip': 'clips clamp clamps مشبك مشابك',
    'strap': 'straps اشرطه',
    'filter': 'filters فلتر',
    'drain': 'drains تصريف',
    'pump': 'pumps مضخه مضخات',
    'patch': 'patches رقع',
    'repair': 'اصلاح',
    'lamp': 'lamps lantern lanterns مصباح فانوس',
    'light': 'lights lighting اضواء',
    'billiard': 'billiards snooker بلياردو',
    'cover': 'covers غطاء اغطيه كفر كفرات',
    'case': 'cases حافظه جراب',
    'phone': 'smartphones smartphone cellphone mobile جوال لهاتف',
    'iphone': 'iphones لايفون للايفون',
    'tent': 'tents خيمه خيام',
    'racket': 'rackets racquet racquets',
    'headphone': 'headphones headset headsets earphones earbuds earbud earphone سماعات',
    'shoe': 'sneakers sneaker trainers footwear',
    'perfume': 'fragrance perfumes fragrances parfum عطر عطور',
    'tv': 'television televisions tvs',
    'foldable': 'folding collapsible',
    'wireless': 'bluetooth cordless',
    'backpack': 'backpacks rucksack rucksacks',
    'tarp': 'tarps tarpaulin tarpaulins',
}
_ALIAS = {term: key for key, group in _ALIASES.items() for term in group.split()}
_GENERIC = set('by at an on to of from or as is it that this your only style premium best hot sale '
               'high quality latest original universal outdoor indoor large small mini size extra '
               'black blue green red white grey gray pink brown gold silver waterproof lightweight '
               'durable foldable portable wireless men women mens womens kids children child adult '
               'accessory supply equipment set kit gear pro max plus'.split())
_DEVICE = {'phone', 'iphone', 'pixel', 'galaxy', 'huawei', 'xiaomi', 'redmi', 'oppo', 'oneplus'}
_CASE = {'case', 'cover', 'pouch', 'bumper', 'shell', 'housing', 'protector'}
_POOL_PARTS = re.compile(
    r'\b(?:billiards?|snooker|cues?|pool table|drains?|skimmers?|filters?|pumps?|valves?|'
    r'outlets?|inlets?|strainers?|baskets?|pipe|gaskets?|fittings?|o rings?|seals?|repair|patch(?:es)?|'
    r'clips?|clamps?|fasteners?|buckles?|rollers?|reels?|winches?|anchors?|springs?|'
    r'cover up|poncho|swimwear|swimsuit|towels?|diaper|nappy|bean bag|lounger|float|'
    r'(?:cover|tarp) weights?|water bags?|chair covers?|furniture|chaise lounge|daybed|'
    r'floor liners?|ground (?:cloth|sheet|mat|cover)|underlay|groundsheet|greenhouse|'
    r'plant cover|shade sail|sunshade net|مضخه|مضخات|فلتر|تصريف|صمام|مشابك|اصلاح|بلياردو)\b')
_POOL_AUX = set('strap cable rope bag holder hook tensioner'.split())
_TENT_PARTS = re.compile(
    r'\b(?:tent (?:stakes?|pegs?|poles?|clips?|ropes?|fans?|lamps?|lights?|heaters?|'
    r'repair|footprints?|hooks?|nails?|bags?|stoves?)|(?:lights?|fans?|heaters?|lanterns?|'
    r'ropes?|clips?|mats?|stoves?) for (?:camping )?tents?|guy lines?|tent accessories)\b')


def _terms(text):
    names = set()
    for word in tokens(re.sub(r'\biphone(?=\d)', 'iphone ', text, flags=re.I)):
        if word in _ALIAS:
            word = _ALIAS[word]
        elif word.isascii() and word.endswith(('sses', 'ches', 'shes', 'xes')):
            word = word[:-2]
        elif len(word) > 3 and word.isalpha() and word.isascii() and word.endswith('s') and not word.endswith(('ss','us','is')):
            word = word[:-1]
        names.add(word)
    if 'سباحه' in names and names.intersection({'حمام','حوض','لحمام','لحوض','للحوض','احواض','حمامات'}):
        names.add('pool')
    return names


def _plain(text):
    return re.sub(r'[^\w]+', ' ', text.casefold()).strip()


def _pool_cover(terms, text):
    return ('pool' in terms and bool(terms & {'cover','blanket','tarp'})
            and not terms.intersection(_DEVICE | _POOL_AUX | {'table','cue','case','accessory','clip','patch','repair'})
            and not _POOL_PARTS.search(text))


def ali_keywords(query):
    """Disambiguate 'pool' and 'cover' without changing other merchants or pages."""
    terms = _terms(query)
    if _pool_cover(terms, _plain(query)) and 'tarp' not in terms:
        if query.isascii():
            expanded = re.sub(r'\b(?:swimming +)?pool +covers?\b', 'swimming pool cover tarp',
                              query, count=1, flags=re.I)
            if len(expanded) <= 100:
                return expanded
        elif terms <= {'pool','cover','سباحه','حمام','حوض','لحمام','لحوض','للحوض','حمامات'}:
            return 'swimming pool cover tarp'
    return query


def ali_matches(rows, query, category='', language='en'):
    """Only compare like-language titles. Keep the category independent of optional facets."""
    wanted = _terms(query)
    core = _terms(category) if category else wanted
    anchors = {w for w in core - _GENERIC if len(w) > 1 and not w.isdigit()}
    pool = _pool_cover(core, _plain(category or query))
    pool_part = wanted & {'clip','strap','filter','drain','pump','patch','repair','reel','roller','weight'}
    if not category and pool_part:
        pool = False
    tent = 'tent' in core and core <= {'tent','camping'} | _GENERIC
    phone = bool(core & _DEVICE)
    want_case = bool(wanted & _CASE)
    device_models = wanted & (_DEVICE - {'phone'})
    # A multi-model case is fine when the requested generation is listed.
    generation = re.search(r'\biphone\s*(\d{1,2})(?!\d)', query, re.I)
    allow_device = phone and (want_case or 'accessory' in wanted)
    compare_english = language == 'en' and bool(anchors) and all(t.isascii() for t in anchors)
    ranked = []
    for row in rows:
        title = row['title']
        have = _terms(title)
        text = _plain(title)
        # Reject phone accessories sold with an unrelated printed motif.
        if have & _DEVICE and have & _CASE and not allow_device and (pool or language in ('en', 'ar')):
            continue
        if language not in ('en', 'ar'):
            ranked.append((0, row))
            continue
        if pool:
            if not ('pool' in have and have & {'cover','blanket','tarp','net','film'}):
                continue
            if (_POOL_PARTS.search(text) or have & _DEVICE or
                    have & {'billiard','table','cue','clip','repair','patch','filter','drain','pump'}):
                continue
            if have & _POOL_AUX and not re.search(r'\b(?:with|includes?)\b.*\b(?:rope|cable|strap|bag)s?\b', text):
                continue
        elif pool_part and 'pool' in core:
            if 'pool' not in have or not have & pool_part:
                continue
        elif tent:
            if 'tent' not in have or _TENT_PARTS.search(text):
                continue
        elif phone and want_case:
            if generation and not re.search(r'(?<!\d)' + generation[1] + r'(?!\d)', text):
                continue
            if device_models and not device_models & have:
                continue
            if not (have & _DEVICE and have & _CASE):
                continue
        elif compare_english and re.search('[a-z]', text):
            # Require product evidence instead of a shared colour, size or shipping word.
            hits = anchors & have
            if not hits or len(hits)*2 < len(anchors):
                continue
            if 'racket' in anchors:
                sports = anchors & {'tennis','padel','badminton','squash'}
                if 'racket' not in have or (sports and not sports & have):
                    continue
                extras = {'cover','case','bag','overgrip','protector','sticker','string','grip'}
                if not (core & extras or 'accessory' in core) and re.search(
                        r'\b(?:rac?quets?|rackets?) (?:bags?|covers?|cases?|overgrips?|protectors?|strings?|stickers?)\b',text):
                    continue
            if 'cover' in anchors and len(anchors) > 1 and not (hits - {'cover'} and have & _CASE):
                continue
        score = len(have & wanted)
        ranked.append((score, row))
    return [row for _, row in sorted(ranked, key=lambda pair:pair[0], reverse=True)]
