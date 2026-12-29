"""Supplement signed phone groups with current Kuwait retail pages in the private lab."""
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, wait
from urllib.parse import urlsplit

# Product URLs are discovery hints. Stock, identity and price must come from
# a fresh product page. Never use search snippets, ad prices or monthly payments.
KNOWN_PAGES = {
    ('iPhone 18 Pro', 512): (
        'https://www.jarir.com/kw-en/apple-iphone-18-pro-smartphones-689858.html',
        'https://www.jarir.com/kw-en/apple-iphone-18-pro-smartphones-689855.html',
        'https://www.jarir.com/kw-en/apple-iphone-18-pro-smartphones-689856.html',
        'https://chipsorders.com/kw-ar/product/apple-iphone-18-pro-mobile-512gb-glacier-esim-japan-version',
    ),
}
RETAILERS = {'www.jarir.com':'جرير', 'chipsorders.com':'CHIPS'}
DIRECT = re.compile(r'https://(?:www\.jarir\.com/kw-en/[a-z0-9-]+-\d+\.html|chipsorders\.com/kw-(?:ar|en)/product/[a-z0-9-]+)')
CART = re.compile(r'\badd to (?:cart|basket)\b|أضف للسلة|أضف إلى السلة', re.I)
UNAVAILABLE = re.compile(r'out of stock|sold out|notify me|غير متوفر|نفدت الكمية|أبلغني', re.I)
PRICE = re.compile(r'(?:\bK(?:W)?D\s*([0-9]{1,4}\.\d{1,3})\b|\b([0-9]{1,4}\.\d{1,3})\s*(?:KWD|KD|د\s*\.\s*ك))', re.I)
_POOL = ThreadPoolExecutor(max_workers=6, thread_name_prefix='lab-kw')
_LOCK = threading.Lock()
_JOBS = {}


def schedule(key, fn, *args):
    now = time.monotonic()
    with _LOCK:
        if key in _JOBS and _JOBS[key][0] > now:
            return _JOBS[key][1]
        for k in list(_JOBS):
            if _JOBS[k][0] <= now and _JOBS[k][1].done():
                del _JOBS[k]
        if len(_JOBS) >= 96:
            return None
        f = _POOL.submit(fn, *args)
        _JOBS[key] = (now + 90, f)
        return f


def retail_price(text, host):
    """Only the repeated cash amount in the product's buy box can win."""
    text = re.sub(r'(?<=\d)\s*\.\s*(?=\d)', '.', text)
    carts = list(CART.finditer(text))
    if not carts or UNAVAILABLE.search(text[:carts[0].end()+30]):
        return None
    if host == 'www.jarir.com':
        # The cart total must agree with the main product price, before financing.
        cart = carts[0]
        offers = re.split(r'(?i)starting from|per month|installments?', text[:cart.start()])[0]
        main = [float(a or b) for a,b in PRICE.findall(offers)]
        if re.search('you saved',offers,re.I) and len(main)>1:
            main = main[1:]
        if not main:
            return None
        amount = main[0]
        tail = PRICE.search(text[cart.end():cart.end()+60])
        if tail:
            if float(next(v for v in tail.groups() if v))!=amount:
                return None
        elif len(main)!=2 or main[1]<=amount or not re.search(r'\d+\s*%',offers):
            return None
    else:
        # CHIPS repeats the primary price beside the payment-plan widget.
        box = re.split(r'نظرة عامة|الوصف|product overview|description',text,flags=re.I)[0]
        hits = list(PRICE.finditer(box))
        if len(hits)<2 or re.search(r'(?i)دفعات|قسّم|installment|per month',box[:hits[0].start()]):
            return None
        amount = next(v for v in hits[0].groups() if v)
        if not any(amount in hit.groups() for hit in hits[1:]):
            return None
    return float(amount) if float(amount) > 0 else None


def read_product(services, url):
    from findzia_price_lab import iphone_label, storage_sizes, words, PHONE_EXCLUSIONS, NON_NEW
    if not DIRECT.fullmatch(url):
        return None
    host = urlsplit(url).hostname
    document = services['_web_merchant_document'](url, headers=dict(services.get('HEADERS', {})),
                    timeout=(2, 4), max_bytes=3500000)
    if (document.get('reason') or document.get('status') != 200
            or document.get('url','').split('?')[0] != url):
        print('LAB RETAIL',host,'http',document.get('status'),document.get('reason'),flush=True)
        return None
    soup = services['BeautifulSoup'](document['text'], 'html.parser')
    h1 = soup.find('h1')
    if not h1:
        print('LAB RETAIL',host,'no_heading',flush=True)
        return None
    body = ' '.join(str(v).strip() for v in h1.find_all_next(string=True,limit=500)
                    if v.parent.name not in ('script','style','noscript') and type(v).__name__!='Comment' and str(v).strip())
    text = re.sub(r'\s+', ' ', body[:2200].replace('\u200f','').replace('\u200e',''))
    # Use only the heading and adjoining specification line for product identity.
    identity = re.split(r'(?i)you saved|\bKD\b|رمز المنتج|\bsku\b|\bfrom apple\b', text[:145])[0]
    model = iphone_label(identity)
    sizes = {n for n in storage_sizes(identity) if n >= 64}
    if (not model or len(sizes)!=1 or PHONE_EXCLUSIONS.search(words(identity))
            or NON_NEW.search(words(identity))):
        print('LAB RETAIL',host,'identity',flush=True)
        return None
    amount = retail_price(text, host)
    if not amount:
        layout = re.findall(r'(?i)KD|\d{1,4}\s*\.\s*\d{1,3}|د\s*\.\s*ك|cart|you saved|starting from|السلة|دفعات|sold out|notify me|out of stock|%|غير متوفر',text[:540])
        print('LAB RETAIL',host,'price',layout,flush=True)
        return None
    print('LAB RETAIL',host,'quote',flush=True)
    meta = soup.find('meta',property='og:image')
    image = str(meta.get('content','')) if meta else ''
    row = dict(url=url,raw_title=identity.strip(),store=RETAILERS[host],price_verified=True,
               price_source='page_dom',in_stock=True,product_image=image if image.startswith('https://') else '',
               edition='نسخة اليابان' if 'japan' in url else '')
    return (model, sizes.pop()), dict(row=row,money=dict(amount=amount,currency='KWD',
                                                    shipping=None,shipping_known=False))


def discover(services, model, size):
    from findzia_price_lab import storage_label
    data = services['_serper_json']('search',dict(q='Apple '+model+' '+storage_label(size)+' Kuwait Jarir CHIPS',
                                       gl='kw',hl='en',num=10), 3.5, purpose='listing_price') or {}
    urls = []
    for item in data.get('organic') or []:
        url = str(item.get('link') or '').split('?')[0]
        if DIRECT.fullmatch(url) and url not in urls:
            urls.append(url)
    return urls[:4]


def begin(services, groups):
    if not services.get('_web_merchant_document') or not services.get('BeautifulSoup'):
        return None
    keys = [(model,size) for model,size,items in groups if size and items and
            re.fullmatch(r'iPhone \d{1,2}(?: (?:Pro Max|Plus|Pro|Mini|Air))?',model)]
    if not keys:
        return None
    pages = {url for key in keys for url in KNOWN_PAGES.get(key,())}
    for label,size,items in groups:
        if (label,size) not in keys:
            continue
        for item in items:
            url = item['row']['url'].split('?')[0]
            if DIRECT.fullmatch(url) and len(pages)<6:
                pages.add(url)
    jobs = {url:schedule(url,read_product,services,url) for url in pages}
    lookups = []
    if services.get('_serper_json') and services.get('SERPER_API_KEY'):
        # Limit paid lookups for a broad family search; do not fan out per colour.
        for key in sorted(keys,key=lambda k: k not in KNOWN_PAGES)[:2]:
            lookups.append(schedule(key,discover,services,*key))
    return jobs,lookups,time.monotonic()+9


def finish(state, services, groups):
    if not state:
        return
    jobs,lookups,deadline = state
    def ready(tasks):
        done,_ = wait([f for f in tasks if f], timeout=max(0,deadline-time.monotonic()))
        return [f.result() for f in done if not f.cancelled() and not f.exception() and f.result()]
    for urls in ready(lookups):
        for url in urls:
            if url not in jobs and len(jobs)<8:
                jobs[url]=schedule(url,read_product,services,url)
    results = ready(jobs.values())
    for model,size,items in groups:
        for key,item in results:
            if key != (model,size):
                continue
            items[:] = [c for c in items if c['row']['url'].split('?')[0] != item['row']['url']]
            items.append(item)
