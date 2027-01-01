"""Kuwait price lab: bounded discovery and store-specific product buy boxes."""
import re
from urllib.parse import urlsplit

STORES = {'wibi.com.kw': 'WiBi', 'mobile2000.com': 'Mobile 2000'}
CELLULAR = re.compile(r'\b(?:cellular|5g|4g|lte|خلوي|خلويه|خلوية|شريحة)\b', re.I)
IPAD = re.compile(r'\b(?:i[ -]?pad|[اأإآ]ي\s*باد)\b', re.I)


def tablet_match(query, evidence):
    """Guard connectivity before the common model and capacity checks."""
    if not IPAD.search(query) and not re.search(r'(?i)\b(?:matepad|tablet|galaxy[ -]tab)\b',query):
        return True
    if CELLULAR.search(query):
        return bool(CELLULAR.search(evidence)) and not re.search(r'\bwi[\s-]?fi[\s-]+only\b', evidence, re.I)
    if re.search(r'\bwi[\s-]?fi\b', query, re.I):
        return not CELLULAR.search(evidence) and bool(re.search(r'(?i)\b(?:wi[ -]?fi|واي فاي)\b',evidence))
    return True


def leads(query):
    # These are product links and manufacturer identifiers only. Neither
    # stock nor price may be inferred from the directory or search snippets.
    from findzia_price_lab import specs, storage_sizes, words
    text = words(query)
    codes = re.findall(r'\b(me7[wx]4)(?:ab)?\b', text, re.I)
    if not codes and not (IPAD.search(text) and re.search(r'\b(pro|برو)\b', text)
                          and 'm5' in text.split() and specs(query).get('inch') == {13}
                          and storage_sizes(query) == {256} and CELLULAR.search(text)):
        return [], []
    urls, parts = [], []
    for code, color in [('ME7W4', 'space-black'), ('ME7X4', 'silver')]:
        if codes and code.lower() not in codes:
            continue
        if (color == 'silver' and re.search(r'\b(black|أسود|اسود)\b',text)
                or color == 'space-black' and re.search(r'\b(silver|فضي)\b',text)):
            continue
        parts.append(code)
        urls += [
            f'https://wibi.com.kw/products/apple-ipad-pro-m5-2025-13-256gb-wi-fi-cellular-{color}-standard-glass',
            f'https://mobile2000.com/products/apple-ipad-pro-13-inch-m5-chip-256gb-wi-fi-cellular-standard-glass-{color}',
        ]
    return urls, parts


def targeted_terms(query, rows, visual):
    """Decide coverage using the requested variant, not the whole result count."""
    from findzia_price_lab import (has_model, matches_specs, specs, storage_sizes, words,
                                   requirements, MEASURE, measure_text, read_evidence, usable_quote)
    text = ' '.join(query.split())[:120]
    if not text or visual:
        return [], []
    required = specs(text)
    capacity = storage_sizes(text)
    models = requirements(MEASURE.sub(' ', measure_text(text)))
    seeds, parts = leads(text)
    merchants = set()
    refresh = {}
    for r in rows:
        if r.get('country') != 'kw' or r.get('market_scope') == 'global':
            continue
        evidence = read_evidence(r)
        if (not matches_specs(required, evidence) or not capacity.issubset(storage_sizes(evidence))
                or not all(has_model(c, evidence) for c in models) or not tablet_match(text, evidence)):
            continue
        host = urlsplit(r['url']).hostname
        if not host:
            continue
        if host in STORES and r.get('price'):
            refresh.setdefault(host, r['url'])
        if (r.get('price_verified') and r.get('price') and r.get('in_stock') is True
                and usable_quote(r) and r.get('match_type') == 'exact'):
            merchants.add(host.removeprefix('www.'))
        code = str(r.get('card_model') or '').strip().upper()
        if (len(parts)<3 and re.fullmatch(r'(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{5,18}(?:/A)?',code)
                and r.get('price_verified') and r.get('match_type') == 'exact'
                and code not in parts and code.lower() not in models):
            parts.append(code)
    if len(merchants)>1 and not seeds:
        return [], []
    seeds = list(dict.fromkeys(seeds + list(refresh.values())))
    # Only the new store adapters may use these refresh links directly.
    simple = re.sub(r'\b(?:wi[\s-]?fi\s*\+?\s*cellular|cellular)\b','5G',text,flags=re.I)
    simple = re.sub(r'(\d+)[ -]+inch(?:es)?\b',r'\1',simple,flags=re.I)
    simple = re.sub(r'[^\w. -]+',' ',simple).strip()
    if not simple:
        return seeds, []
    terms = []
    if parts:
        terms.append('('+' OR '.join('"'+p+'"' for p in parts[:3])+') Kuwait')
    if simple.casefold()!=text.casefold():
        terms.append(simple)
    if models or capacity or re.search(r'\b(?:apple|samsung|laptop|ipad|iphone|macbook|sony|dell|lenovo|tablet|asus|ايباد|ايفون)\b',words(text)):
        for host in STORES:
            if host not in merchants and not any(urlsplit(u).hostname == host for u in seeds):
                terms.append('site:'+host+'/products/ '+simple+' KWD')
    # Always give sparse results another route, even for products with no SKU.
    if not terms:
        terms.append(simple+' KWD')
    return seeds, terms[:3]


def product_url(url):
    u = urlsplit(url)
    return (u.scheme == 'https' and u.netloc in STORES and not u.query and not u.fragment
            and bool(re.fullmatch(r'/(?:collections/[\w-]+/)?products/[\w-]+/?', u.path)))


def buy_box(services, url):
    """Read one identified product only, before related items and other offers."""
    if not product_url(url):
        return None
    doc = services['_web_merchant_document'](url,headers=dict(services.get('HEADERS',{})),
            timeout=(2,4),max_bytes=4500000,max_redirects=0)
    if doc.get('status') != 200 or doc.get('reason') or doc.get('url') != url:
        print('LAB STORE',urlsplit(url).hostname,'page',doc.get('status'),doc.get('reason'),flush=True)
        return None
    soup = services['BeautifulSoup'](doc['text'],'html.parser')
    title = soup.find('h1')
    if not title or not title.get_text(strip=True):
        print('LAB STORE',urlsplit(url).hostname,'no heading',flush=True)
        return None
    host = urlsplit(url).hostname
    chunks = []
    for node in title.find_all_next(string=True,limit=220):
        if node.parent.name in ('script','style','noscript','template') or type(node).__name__ == 'Comment':
            continue
        if node.find_parent(['footer','aside']):
            break
        chunks.append(str(node))
        if re.search(r'add to (?:cart|basket)',str(node),re.I):
            break
    box = re.split(r'\b(?:related products|you may also like|frequently bought together)\b',
                   ' '.join(' '.join(chunks).split())[:1200], flags=re.I)[0]
    sku = re.search(r'\bSKU\s*:\s*([A-Za-z0-9][A-Za-z0-9./_-]{2,39})\b',box,re.I)
    print('LAB STORE',host,'box',bool(sku),'stock',bool(re.search(r'\bin stock\b',box,re.I)),
          'cart',bool(re.search('add to cart',box,re.I)),'kwd',box.count('KWD'),flush=True)
    if not sku:
        return None
    if re.search(r'\b(?:sold out|out of stock|unavailable)\b',box,re.I):
        return dict(url=url,unavailable=True)
    if (not re.search(r'\bin stock\b',box,re.I) or not re.search(r'\badd to (cart|basket)\b',box,re.I)
            or re.search(r'\b(?:from KWD|monthly|instalments?|installments?|pre[- ]?order|per month|choose options)\b',box,re.I)
            or len(re.findall(r'\bSKU\s*:', box,re.I))!=1):
        return None
    # Reject variant selectors whose active price is not bound to this URL.
    form = soup.select_one('form[action*="/cart/add"] select[name="id"]')
    if form and len(form.find_all('option'))>1:
        return None
    online = re.split(r'Qurain Exclusive Showroom Price|Grab it for',box,flags=re.I)[0]
    if host=='wibi.com.kw':
        amounts = re.findall(r'\bKWD\s*(\d{1,5}\.\d{1,3})\b',online,re.I)
    else:
        amounts = re.findall(r'\b(\d{1,5}\.\d{1,3})\s*KWD\b',online,re.I)
    if not 1 <= len(amounts) <= 2:
        return None
    price = float(amounts[-1] if host=='wibi.com.kw' else amounts[0])
    if price <= 0 or price != min(map(float, amounts)):
        return None
    meta=soup.find('meta',property='og:image')
    image=(meta.get('content') or '') if meta else ''
    row=dict(url=url,raw_title=title.get_text(' ',strip=True)[:300],card_model=sku[1],
             country='kw',market_scope='local',store=STORES[host],in_stock=True,
             price_verified=True,price_source='page_dom',price_kind='exact',price_source_url=url,
             price=f'{price:.3f} KWD',price_amount=price,currency='KWD',
             product_image=image if image.startswith('https://') else '')
    promo = re.search(r'Qurain Exclusive Showroom Price\s+Grab it for\s+(\d+(?:\.\d{1,3})?)\s*KD\s+'
                      r'(\d+(?:\.\d{1,3})?)\s*KD\s+from WiBi Qurain Showroom\b',box,re.I)
    if host=='wibi.com.kw' and promo and float(promo[2])==price and 0<float(promo[1])<price:
        row['qurain_kwd']=float(promo[1])
    return row

def public_variant(services, url):
    """Cross-check two public Shopify product representations for these KWD stores.
    The decimal price comes from the product, availability from the same variant.
    No assumption about tracked inventory, and no other currencies or markets.
    """
    import json
    from decimal import Decimal
    from findzia_price_electronics import SHOPIFY, NAMES, domain, direct
    u=urlsplit(url)
    if not product_url(url) and not (u.hostname in SHOPIFY and direct(url)
            and re.fullmatch(r'/(?:ar/|en/)?(?:collections/[\w-]+/)?products/[\w-]+/?',u.path)):
        return None
    handle=u.path.rstrip('/').split('/')[-1]
    base='https://'+u.hostname+'/products/'+handle
    def fetch(ext):
        endpoint=base+ext
        d=services['_web_merchant_document'](endpoint,purpose='api',headers={'Accept':'application/json'},
            timeout=(1.5,2.5),max_bytes=600000,max_redirects=0)
        if d.get('reason') or d.get('status')!=200 or d.get('url')!=endpoint:
            print('LAB STORE',u.hostname,ext,d.get('status'),d.get('reason'),flush=True)
            return {}
        return json.loads(d['text'],parse_float=str)
    ajax=fetch('.js')
    if not ajax or ajax.get('handle')!=handle or len(ajax.get('variants') or [])!=1:
        return None
    variant=ajax['variants'][0]
    if variant.get('available') is False:
        return dict(url=url,unavailable=True)
    if (variant.get('available') is not True or not variant.get('id') or not variant.get('sku')
            or ajax.get('price_varies') or variant.get('requires_selling_plan')):
        return None
    item=fetch('.json').get('product') or {}
    if (item.get('handle')!=handle or not item.get('title') or not item.get('id')
            or item.get('id')!=ajax.get('id') or len(item.get('variants') or [])!=1):
        return None
    exact=item['variants'][0]
    decimal=str(exact.get('price',''))
    if (variant['id']!=exact.get('id') or variant['sku']!=exact.get('sku')
            or not re.fullmatch(r'[0-9]{1,5}(?:\.[0-9]{1,3})?',decimal)
            or not re.fullmatch(r'\d+',str(variant.get('price','')))
            or exact.get('available') is False or not float(decimal)):
        return None
    # Require an explicit store currency. Do not infer it from the shopper.
    currencies={str(x['currency']).upper() for x in [item,ajax,variant,exact] if x.get('currency')}
    if not currencies:
        # The store's own localized cart supplies presentment currency for Ajax.
        cart_url='https://'+u.hostname+'/cart.js'
        d=services['_web_merchant_document'](cart_url,purpose='api',headers={'Accept':'application/json'},
            timeout=(1.5,2),max_bytes=90000,max_redirects=0)
        if d.get('reason') or d.get('status')!=200 or d.get('url')!=cart_url:
            return None
        currencies.add(json.loads(d['text']).get('currency'))
    if currencies!={'KWD'} or Decimal(str(variant['price'])) not in (Decimal(decimal)*100,Decimal(decimal)*1000):
        return None
    image=str((item.get('image') or {}).get('src') or '')
    return dict(url=url,raw_title=item['title'][:300],card_model=str(variant['sku'])[:90],
                country='kw',market_scope='local',store=STORES.get(u.hostname) or NAMES[domain(url)],in_stock=True,
                price_verified=True,price_source='shopify_product_json',price_kind='exact',price_source_url=url,
                price=decimal+' KWD',price_amount=float(decimal),currency='KWD',
                product_image=image if image.startswith('https://') else '')
