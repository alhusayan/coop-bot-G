"""Supplement any signed product search with current Kuwait retail pages in the private lab."""
import re
import findzia_price_stores as stores
import json
from html import unescape
import threading
import time
from concurrent.futures import ThreadPoolExecutor, wait
from urllib.parse import urlsplit
from itertools import zip_longest

# Product URLs are discovery hints. Stock, identity and price must come from
# a fresh product page to enter the verified ranking.
KNOWN_PAGES = {
    ('iPhone 18 Pro', 512): (
        'https://www.jarir.com/kw-en/apple-iphone-18-pro-smartphones-689858.html',
        'https://www.jarir.com/kw-en/apple-iphone-18-pro-smartphones-689855.html',
        'https://www.jarir.com/kw-en/apple-iphone-18-pro-smartphones-689856.html',
        'https://chipsorders.com/kw-ar/product/apple-iphone-18-pro-mobile-512gb-glacier-esim-japan-version',
    ),
}
RETAILERS = {'www.alfuhod.com':'Alfuhod', 'alfuhod.com':'Alfuhod', 'mfono.com':'Mufaddal Fono', 'ar.mfono.com':'Mufaddal Fono', 'a1store-kw.com':'A1 Store', 'www.jarir.com':'جرير', 'chipsorders.com':'CHIPS'}
DIRECT = re.compile(r'https://(?:www\.jarir\.com/kw-en/[a-z0-9-]+-\d+\.html|chipsorders\.com/kw-(?:ar|en)/product/[a-z0-9-]+)')
CART = re.compile(r'\badd to (?:cart|basket)\b|أضف للسلة|أضف إلى السلة', re.I)
UNAVAILABLE = re.compile(r'out of stock|sold out|notify me|غير متوفر|نفدت الكمية|أبلغني', re.I)
PRICE = re.compile(r'(?:\bK(?:W)?D\s*([0-9]{1,4}\.\d{1,3})\b|\b([0-9]{1,4}\.\d{1,3})\s*(?:KWD|KD|د\s*\.\s*ك))', re.I)
_POOL = ThreadPoolExecutor(max_workers=9, thread_name_prefix='lab-kw')
_LOCK = threading.Lock()
_JOBS = {}


def schedule(key, fn, *args, executor=_POOL):
    now = time.monotonic()
    with _LOCK:
        previous = _JOBS.get(key)
        if previous:
            expires, job = previous
            if not job.done():
                return job
            if expires > now and not job.cancelled() and not job.exception() and job.result():
                return job
            del _JOBS[key]
        for k in list(_JOBS):
            if _JOBS[k][0] <= now and _JOBS[k][1].done():
                del _JOBS[k]
        # Completed pages cannot consume the active request budget. Evict
        # the oldest completed entry first, even inside its reuse window.
        if len(_JOBS) >= 96:
            victim=next((k for k,(_,job) in _JOBS.items() if job.done()),None)
            if victim is None:
                print('LAB RETAIL queue full',flush=True)
                return None
            del _JOBS[victim]
        f = executor.submit(fn, *args)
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
    if not DIRECT.fullmatch(url):
        return None
    host = urlsplit(url).hostname
    document = services['_web_merchant_document'](url, headers=dict(services.get('HEADERS', {})),
                    timeout=(2, 4), max_bytes=3500000)
    if (document.get('reason') or document.get('status') != 200
            or document.get('url','').split('?')[0] != url):
        return None
    soup = services['BeautifulSoup'](document['text'], 'html.parser')
    h1 = soup.find('h1')
    if not h1:
        return None
    body = ' '.join(str(v).strip() for v in h1.find_all_next(string=True,limit=500)
                    if v.parent.name not in ('script','style','noscript') and type(v).__name__!='Comment' and str(v).strip())
    text = re.sub(r'\s+', ' ', body[:2200].replace('\u200f','').replace('\u200e',''))
    # Use only the heading and adjoining specification line for product identity.
    identity = re.split(r'(?i)you saved|\bKD\b|رمز المنتج|\bsku\b|\bfrom apple\b', text[:210])[0]
    if not identity.strip():
        return None
    amount = retail_price(text, host)
    if not amount:
        return None
    meta = soup.find('meta',property='og:image')
    image = str(meta.get('content','')) if meta else ''
    row = dict(url=url,raw_title=identity.strip(),store=RETAILERS[host],price_verified=True,
               price_source='page_dom',price_source_url=url,price_kind='exact',
               price=str(amount)+' KWD',price_amount=amount,currency='KWD',country='kw',in_stock=True,product_image=image if image.startswith('https://') else '',
               edition='نسخة اليابان' if 'japan' in url else '')
    return row


def clean_url(raw):
    """Keep the merchant's variant parameters. Strip only tracking tags."""
    try:
        u = urlsplit(str(raw))
        if (u.scheme != 'https' or not u.hostname or u.username or u.password
                or u.port not in (None,443) or not u.path.strip('/') or len(raw)>2048):
            return ''
        if u.hostname=='www.eureka.com.kw' and re.fullmatch(r'/products/details/[0-9]{3,10}',u.path) and u.query.startswith('name=') and '&' not in u.query:
            return u._replace(query='',fragment='').geturl()
        query = '&'.join(part for part in u.query.split('&') if not re.match(
            r'(?i)^(?:utm_\w+|gclid|srsltid|fbclid)=',part))
        return u._replace(query=query,fragment='').geturl()
    except (ValueError,TypeError):
        return ''


def non_listing(url):
    u = urlsplit(url)
    path = u.path.lower()
    if re.search(r'/(?:support|manuals?|downloads?|help|product-category|customer-service|faq|newsroom)(?:/|$)',path):
        return True
    return bool((u.hostname or '').removeprefix('www.')=='samsung.com' and
                not re.match(r'^/(?:kw|kw_ar|kw_en|ae|ae_ar|gulf|gulf_ar|levant|levant_ar)/',path))


def merchant_url(services, raw):
    url = clean_url(raw)
    if not url or non_listing(url):
        return ''
    import findzia_price_electronics as shops
    if shops.direct(url) or DIRECT.fullmatch(url) or re.fullmatch(r'https://(?:www\.)?shrwaa\.com/(?:en|ar)/[\w%-]+-[\w%-]+/?',url):
        return url
    host = urlsplit(url).hostname
    if re.search(r'(^|\.)(google|youtube|instagram|facebook|tiktok|pinterest|reddit|labeb|pricena|kanbkam|pricespy|pricerunner|idealo|phones7|geizhals|shopmania|kelkoo)\.',host):
        return ''
    direct = services.get('_web_is_direct_product_page_url')
    return url if direct and direct(url,'') else ''


def store_api(services,url):
    """Public WooCommerce Store API for linked merchants. Require one purchasable SKU."""
    u = urlsplit(url)
    slug = u.path.strip('/').split('/')[-1]
    if u.query or not re.fullmatch('[a-z0-9-]+',slug):
        return None
    api = u._replace(path='/wp-json/wc/store/v1/products',query='slug='+slug).geturl()
    doc = services['_web_merchant_document'](api,headers={'Accept':'application/json'},
        timeout=(2,4),max_bytes=500000,max_redirects=0)
    if doc.get('reason') or doc.get('status')!=200:
        return None
    products = json.loads(doc['text'])
    if not isinstance(products,list) or len(products)!=1:
        return None
    item = products[0]
    if (item.get('slug')==slug and clean_url(item.get('permalink')).rstrip('/')==url.rstrip('/')
            and (item.get('is_in_stock') is False or item.get('is_purchasable') is False or item.get('is_on_backorder'))):
        return {'unavailable':True, 'url':url}
    prices = item.get('prices') or {}
    current = str(prices.get('price',''))
    if (item.get('type')!='simple' or item.get('slug')!=slug
            or clean_url(item.get('permalink')).rstrip('/')!=url.rstrip('/')
            or not item.get('name') or item.get('is_in_stock') is not True
            or item.get('is_purchasable') is not True or item.get('is_on_backorder')
            or prices.get('currency_code')!='KWD' or prices.get('price_range')
            or prices.get('currency_minor_unit') not in (2,3)
            or not re.fullmatch('[0-9]{1,10}',current) or not int(current)):
        return None
    amount = int(current)/10**prices['currency_minor_unit']
    image = (item.get('images') or [{}])[0].get('src','')
    return dict(url=url,raw_title=unescape(item['name'])[:300],card_model=str(item.get('sku') or '')[:90],
                store=RETAILERS.get(u.hostname,u.hostname),price_verified=True,market_scope='local',
                price_source='page_json',price_source_url=url,price_kind='exact',
                price=str(amount)+' KWD',price_amount=amount,currency='KWD',country='kw',in_stock=True,
                product_image=image if image.startswith('https://') else '')


def woo_product(services, url):
    """Read the primary WooCommerce buy box. Ignore carousels, old and instalment prices."""
    doc = services['_web_merchant_document'](url, headers=dict(services.get('HEADERS',{})),
                timeout=(2,4), max_bytes=4000000)
    if (doc.get('reason') or doc.get('status')!=200 or
            clean_url(doc.get('url')).rstrip('/')!=url.rstrip('/')):
        print('LAB RETAIL document', doc.get('status'),doc.get('reason'),flush=True)
        return None
    soup = services['BeautifulSoup'](doc['text'], 'html.parser')
    h1 = soup.select_one('h1.product_title')
    box = h1.find_parent(class_='summary') if h1 else None
    if not box and h1:
        box = h1.find_parent(class_='product')
    if box and box.select_one('.out-of-stock, .available-on-backorder'):
        return {'unavailable':True, 'url':url}
    if not box or box.select_one('form.variations_form'):
        return None
    buy = box.select_one('form.cart button.single_add_to_cart_button:not([disabled]):not(.disabled)')
    price = box.select_one('p.price, div.price')
    if not buy or not price:
        return None
    sale = price.find('ins') or price
    figures = sale.select('.woocommerce-Price-amount')
    if len(figures)!=1:
        return None
    raw = re.sub(r'[\s\u200e\u200f\u061c]','',figures[0].get_text()).translate(DIGITS)
    parts = re.fullmatch(r'(?:(KWD|KD|د\.?ك\.?)?([0-9]+(?:\.\d{1,3})?)(KWD|KD|د\.?ك\.?)?)',raw,re.I)
    if not parts or not (parts[1] or parts[3]) or float(parts[2])<=0:
        return None
    meta = soup.find('meta',property='og:image')
    image = str(meta.get('content','')) if meta else ''
    title = h1.get_text(' ',strip=True)
    if not title:
        return None
    host = urlsplit(url).hostname
    sku = box.select_one('.sku')
    row = dict(url=url,raw_title=title[:300],card_model=sku.get_text(strip=True)[:90] if sku else '',
                store=RETAILERS.get(host,host),price_verified=True,market_scope='local',
                price_source='page_dom',price_source_url=url,price_kind='exact',
                price=parts[2]+' KWD',price_amount=float(parts[2]),currency='KWD',country='kw',in_stock=True,
                product_image=image if image.startswith('https://') else '')
    # Only a single-product summary can bind the payment terms to its price.
    if (box.select_one('.related, .upsells, [hidden], .products') is None
            and len(box.select('form.cart'))==1 and len(box.select('h1.product_title'))==1):
        from decimal import Decimal
        from findzia_price_hybrid import knet_saving, host as domain, HOSTS
        if domain(url) in HOSTS:
            amount = Decimal(parts[2])
            saving = knet_saving(box.get_text(' ',strip=True),amount)
            if saving:
                row['knet_kwd']=float(amount-saving)
    return row


def page_offer(services, url):
    """Use the main engine's safe merchant fetcher, product metadata and price policy."""
    import findzia_price_electronics as shops
    if shops.domain(url)=='eureka.com.kw':
        from findzia_price_native import detail
        return detail(url)
    if shops.best.product(url):
        return shops.best.read(services,url)
    if urlsplit(url).hostname in ('shrwaa.com','www.shrwaa.com'):
        from findzia_price_hybrid import shrwaa
        return shrwaa(services,url)
    if stores.product_url(url):
        for reader in (stores.buy_box,stores.public_variant):
            try:
                offer = reader(services,url)
                if offer:
                    print('LAB STORE',urlsplit(url).hostname,reader.__name__,'unavailable' if offer.get('unavailable') else 'verified',flush=True)
                    return offer
            except (ValueError, TypeError, KeyError, AttributeError, OSError) as exc:
                print('LAB STORE',urlsplit(url).hostname,reader.__name__,type(exc).__name__,flush=True)
        return None
    if shops.domain(url)=='mfono.com' and shops.direct(url):
        from findzia_price_mfono import mobile
        try:
            offer=mobile(url)
            if offer:
                print('LAB MF mobile read',not offer.get('unavailable'),flush=True)
                return offer
        except Exception as exc:
            print('LAB MF mobile',type(exc).__name__,flush=True)
    if urlsplit(url).hostname in shops.WOO and urlsplit(url).path.startswith('/product/'):
        try:
            offer = store_api(services,url)
            if offer:
                return offer
        except (ValueError, TypeError, KeyError, AttributeError, OSError):
            pass
    if re.fullmatch(r'/product/[^/]+/?',urlsplit(url).path):
        try:
            offer = woo_product(services,url)
        except (ValueError, TypeError, KeyError, AttributeError, OSError):
            offer = None
        if offer:
            return offer
    if DIRECT.fullmatch(url):
        offer = read_product(services,url)
        if offer:
            return offer
    if shops.direct(url):
        try:
            parsed=shops.read(services,url)
            if parsed:
                return parsed
            if urlsplit(url).hostname in shops.SHOPIFY:
                parsed=stores.public_variant(services,url)
                if parsed:
                    return parsed
        except (ValueError, TypeError, KeyError, AttributeError, OSError):
            pass
    if not services.get('_web_verified_page_snapshot'):
        return None
    market = dict(country='kw',currency='KWD',currencies=['KWD'])
    services['MARKET_CTX'].value = market
    snap = services['_web_verified_page_snapshot'](url, 'kw') or {}
    if snap.get('in_stock') is False or snap.get('stock_status')=='out_of_stock':
        return {'unavailable':True,'url':url}
    return snapshot_offer(services,url,snap,market)


def snapshot_offer(services,url,snap,market):
    if (not snap.get('ok') or not snap.get('is_product') or not snap.get('title')
            or snap.get('price_unit') or snap.get('price_kind') not in (None,'','exact')
            or snap.get('currency')!='KWD' or snap.get('price_confidence')!='high'
            or clean_url(snap.get('url'))!=url):
        return None
    host = urlsplit(url).hostname.removeprefix('www.')
    row = dict(url=url, raw_title=snap['title'][:300], country='kw',currency='KWD',
               store=RETAILERS.get(urlsplit(url).hostname) or host, market_scope='local',
               product_image=snap.get('product_image') or snap.get('image') or '')
    for key in ('card_model','card_brand','card_attributes','condition'):
        if snap.get(key):
            row[key]=snap[key]
    row.update(services['_web_stock_snapshot_facts'](row,snap,market))
    if (row.get('in_stock') is not True or not row.get('price_verified')
            or services['_web_price_review_reason'](row,market)):
        return None
    return row


DIGITS = str.maketrans('٠١٢٣٤٥٦٧٨٩٫٬','0123456789.,')
CASH = r'(?:KWD|KD|د\s*\.?\s*ك\.?)'
NUMBER = r'(?:[1-9]\d{0,2}(?:,\d{3})+|\d{1,6})(?:\.\d{1,3})?'
DISPLAY_PRICE = re.compile(rf'(?<![\w.,])(?:{CASH}\s*({NUMBER})|({NUMBER})\s*{CASH})(?!\w|[.,]\d)',re.I)
EXCLUDE = re.compile(r'installment|instalment|monthly|per month|/mo\b|قس[طّ]|أقساط|شهري|دفعات|خصم|وفّر|'
                     r'\bsave\b|\bwas\b|starting (?:at|from)|from\s+(?:kd|kwd|\d)|يبدأ|ابتداء|\boff\b|'
                     r'\b(?:deposit|down payment|cashback|pre.order|backorder|soldout|outofstock)\b|غير متاح|نفد|'
                     r'\d\s*[-–—]\s*\d|\b(?:USD|AED|SAR|BHD|QAR|OMR)\b|[$€£]',re.I)


def indexed_cash(item):
    """One explicit KWD price on a direct result. Never proof of stock or checkout price."""
    def normalize(v):
        return re.sub(r'[\u200e\u200f\u061c]', '', unescape(str(v or ''))).translate(DIGITS).strip()
    snippet = normalize(item.get('snippet'))[:850]
    price = item.get('price')
    currency = item.get('currency') or item.get('priceCurrency')
    if isinstance(price,dict):
        currency = price.get('currency') or price.get('priceCurrency') or currency
        price = price.get('amount',price.get('price'))
    if currency and str(currency).upper()!='KWD':
        return None
    raw = normalize(price)
    if currency and re.fullmatch(NUMBER,raw):
        raw = 'KWD '+raw
    status = normalize(item.get('availability'))
    text = ' '.join((raw,snippet,status))
    if (item.get('inStock') is False or UNAVAILABLE.search(text) or EXCLUDE.search(text)
            or re.search(r'\d\s*[-–—]\s*'+CASH, text,re.I)):
        return None
    if raw and DISPLAY_PRICE.fullmatch(raw):
        matches = [DISPLAY_PRICE.fullmatch(raw)]
    elif not raw:
        if re.search(r'shipping|delivery fee|توصيل|شحن|\b(?:related products|other sellers)\b',snippet,re.I):
            return None
        # Overlapping amounts (e.g. a model year before an Arabic currency
        # prefix) are ambiguous in running prose. Do not quote either one.
        matches = [DISPLAY_PRICE.match(snippet,m.start()) for m in
                   re.finditer('(?='+DISPLAY_PRICE.pattern+')',snippet,re.I)]
    else:
        return None
    amounts = {float((m[1] or m[2]).replace(',','')) for m in matches}
    if len(amounts)==1 and min(amounts)>0:
        return min(amounts)


def catalog_cash(snippet,code):
    """Require adjacent SKU and KWD fields, without ellipses, prose or other card data."""
    text = unescape(str(snippet or ''))[:1000].translate(DIGITS)
    text = re.sub(r'[\u200e\u200f\u061c]', '', text)
    if UNAVAILABLE.search(text) or EXCLUDE.search(text):
        return None
    sku = r'(?:\bSKU|رمز المنتج|رقم المنتج)\s*[:#-]?\s*'+re.escape(code)+r'\b'
    sep = r'\s*(?:[.·|,،]\s+|\s+)'
    amounts = set()
    for start in re.finditer('(?='+DISPLAY_PRICE.pattern+')',text,re.I):
        m = DISPLAY_PRICE.match(text,start.start())
        if (re.search(sku+sep+'$',text[:m.start()],re.I) or
                re.match(sep+sku,text[m.end():],re.I)):
            amounts.add(float((m[1] or m[2]).replace(',','')))
    if len(amounts)==1 and min(amounts)>0:
        return min(amounts)


def discover(services, term, lang, channel='search'):
    targeted = term.startswith('site:')
    q = term if channel=='shopping' or targeted else term+(' الكويت' if lang=='ar' else ' Kuwait')
    data = services['_serper_json'](channel,dict(q=q,gl='kw',hl=lang,num=15),
                                    5.0 if channel=='shopping' else 3.5,purpose='listing_price') or {}
    results, cards = {}, []
    target = term.split()[0][5:].split('/')[0].removeprefix('www.') if targeted else ''
    codes = re.findall(r'"([A-Z0-9]{7,24})"',term) if targeted else []
    for source in ('shopping','organic'):
        for item in (data.get(source) or [])[:20]:
            if not isinstance(item,dict):
                continue
            raw = clean_url(item.get('link') or item.get('url'))
            if not raw:
                continue
            host = urlsplit(raw).hostname.removeprefix('www.')
            if targeted and host!=target and not (target=='mfono.com' and host=='ar.mfono.com'):
                continue
            if codes and target in RETAILERS:
                for code in codes:
                    amount = catalog_cash(item.get('snippet'),code)
                    if amount:
                        cards.append((code,raw,amount))
            url = merchant_url(services,raw)
            if not url:
                continue
            hints = results.setdefault(url,[])
            amount = indexed_cash(item)
            title = str(item.get('title') or '').strip()[:250]
            if amount and title:
                hints.append((amount,title))
    if targeted:
        # Aggregate diagnostics only. No customer query, price or product URL.
        host = term.split()[0][5:]
        if host in RETAILERS:
            print(f'LAB RETAIL merchant {target} hits {len(results)} direct amounts {sum(bool(v) for v in results.values())} cards {len(cards)}',flush=True)
    return results,cards


def terms_for(query, rows, visual):
    """Use product text only. A photo contributes server-recognised merchant titles."""
    def clean(value):
        value = re.split(r'\s+[|—]\s+|https?://|\b(?:buy online|online at best|price in kuwait)\b',
                         str(value or ''),flags=re.I)[0]
        return re.sub(r'[^\w/+.\-]+',' ',value).strip()[:120]
    terms = []
    text = clean(query)
    if text:
        terms.append((text,'ar' if re.search(r'[\u0600-\u06ff]',text) else 'en'))
    if text and not visual:
        # A broad search may be dominated by a single variant. Use an
        # variant with few verified quotes from multiple merchants for the second lookup.
        from findzia_price_lab import specs,words
        counts,priced = {},{}
        for row in rows:
            if row.get('country')!='kw':
                continue
            title = row.get('raw_title') or row.get('title') or ''
            if not set(words(query).split()).issubset(words(title).split()):
                continue
            for unit,values in specs(title).items():
                if unit in ('inch','ml','g','pcs','mm') and len(values)==1 and unit not in specs(query):
                    key = f'{next(iter(values)):g} {unit}'
                    counts.setdefault(key,set()).add(urlsplit(row['url']).hostname)
                    if row.get('price') and row.get('price_verified'):
                        priced.setdefault(key,set()).add(urlsplit(row['url']).hostname)
        gaps = [n for n in counts if len(counts[n])>=2 and len(priced.get(n,()))<len(counts[n])]
        if gaps:
            best = min(gaps,key=lambda n:(len(priced.get(n,())),-len(counts[n])))
            return [terms[0],(text+' '+best,terms[0][1])]
    if visual:
        rows = sorted(rows,key=lambda r:(r.get('match_type')!='exact',
                           r.get('classification_reason') not in ('same_product','stable_identity_evidence','different_variant')))
    for row in rows:
        if visual and (row.get('photo_match_status')=='rejected' or row.get('match_type')=='unrelated'):
            continue
        name = clean(row.get('raw_title') or row.get('title'))
        if text and not visual and not set(words(text).split()).issubset(words(name).split()):
            continue
        if len(name)<4 or any(name.casefold()==term.casefold() for term,_ in terms):
            continue
        name = ' '.join(name.split()[:11])
        terms.append((name,'ar' if re.search(r'[\u0600-\u06ff]',name) else 'en'))
        if len(terms)==2:
            break
    return terms


def sibling_pages(services, rows, query):
    """Try a bounded set of sibling slugs for missing sizes in verified retail catalogs.
    Slugs are only hints. The product page must independently establish the
    requested model, new measurement, stock, currency and exact price.
    """
    from findzia_price_lab import specs, has_model, requirements, measure_text, MEASURE
    codes = [c for c in requirements(MEASURE.sub(' ',measure_text(query)))
             if re.search('[a-z]',c) and re.search('[0-9]',c)]
    if not codes:
        return {}
    known, sources, counts = {}, [], {}
    for row in rows:
        if row.get('country')!='kw':
            continue
        title = row.get('raw_title') or row.get('title') or ''
        if not all(has_model(c,title) for c in codes):
            continue
        url = clean_url(row.get('url'))
        if not url:
            continue
        u = urlsplit(url)
        for kind,values in specs(title).items():
            if kind not in ('inch','ml','g','pcs','mm') or len(values)!=1:
                continue
            size = next(iter(values))
            if not size.is_integer() or not 1<size<10000:
                continue
            key = (kind,int(size))
            known.setdefault(key,set()).add(u.hostname)
            if row.get('price_verified') and row.get('in_stock') is True:
                counts.setdefault(key,set()).add(u.hostname)
                if not u.query and re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+){4,}(?:\.html)?',u.path.split('/')[-1]):
                    sources.append((key,u))
    targets = sorted((k for k in known if len(known[k])>=2),
                     key=lambda k:(len(counts.get(k,())), -len(known[k]), k))
    out = {}
    for kind,size in targets:
        if specs(query).get(kind,{size})!={size}:
            continue
        for (unit,old),u in sources:
            if unit!=kind or u.hostname in known[(kind,size)]:
                continue
            base,slug = u.path.rsplit('/',1)
            token = '-'+str(old)+'-'
            if slug.count(token)!=1:
                continue
            path = base+'/'+slug.replace(token,'-'+str(size)+'-')
            url = merchant_url(services,u._replace(path=path).geturl())
            if url and url not in out:
                out[url] = (codes,kind,size)
                if len(out)>=3:
                    return out
    return out


def recently_verified(services,query):
    """Consider fresh public page snapshots from other variant searches, without more requests."""
    cache = services.get('WEB_PRODUCT_VERIFY_CACHE')
    lock = services.get('WEB_PRODUCT_VERIFY_LOCK')
    if not lock or not cache or not query:
        return []
    from findzia_price_lab import specs, matches_specs, has_model, requirements, measure_text, MEASURE
    codes = [c for c in requirements(MEASURE.sub(' ',measure_text(query)))
             if re.search('[a-z]',c) and re.search('[0-9]',c)]
    if not codes:
        return []
    now = time.monotonic()
    with lock:
        pages = [v['data'] for v in list(cache.values())[-600:]
                 if 0 <= now-v['ts'] < 90 and v['data'].get('currency')=='KWD']
    required = specs(query)
    offers = []
    market = dict(country='kw',currency='KWD',currencies=['KWD'])
    for snap in reversed(pages):
        title = str(snap.get('title') or '')
        if not all(has_model(code,title) for code in codes) or not matches_specs(required,title):
            continue
        url = merchant_url(services,snap.get('url'))
        if not url or '?' in url or not urlsplit(url).hostname.endswith('.com.kw'):
            continue
        offer = snapshot_offer(services,url,snap,market)
        if offer:
            offers.append(offer)
        if len(offers)>=8:
            break
    return offers


_CATALOG_CACHE = {}


def recent_cards(codes,cards,unavailable):
    """Share short-lived SKU observations between size-specific and family searches."""
    now = time.monotonic()
    with _LOCK:
        for key,expiry in list(_CATALOG_CACHE.items()):
            if expiry<=now:
                del _CATALOG_CACHE[key]
        for code,url,amount in cards:
            if code in codes and url not in unavailable:
                # Do not extend the lifetime on replay of a cached provider response.
                _CATALOG_CACHE.setdefault((code,url,amount),now+180)
        while len(_CATALOG_CACHE)>256:
            del _CATALOG_CACHE[next(iter(_CATALOG_CACHE))]
        return [entry for entry in _CATALOG_CACHE if entry[0] in codes and entry[1] not in unavailable]


def merchant_codes(query,rows):
    """Consensus manufacturer codes in local titles or slugs, for product discovery only."""
    from findzia_price_lab import requirements, MEASURE, measure_text, specs, matches_specs, read_evidence
    anchors = [re.sub('[^a-z0-9]','',c) for c in requirements(MEASURE.sub(' ',measure_text(query)))
               if re.search('[a-z]',c) and re.search('[0-9]',c)]
    if not anchors:
        return []
    observed = {}
    for row in rows:
        if row.get('country')!='kw':
            continue
        evidence = read_evidence(row)
        if not matches_specs(specs(query),evidence):
            continue
        for code in re.findall(r'(?i)\b[a-z0-9]{7,24}\b',evidence):
            if not any(k in code.lower() and len(k)>=3 for k in anchors):
                continue
            observed.setdefault(code.upper(),set()).add(urlsplit(row['url']).hostname.removeprefix('www.'))
    return sorted([c for c in observed if len(observed[c])>=2],key=lambda c:-len(observed[c]))[:3]


def supplement(engine, rows, query, visual, hints=None, unavailable=None, catalog=None):
    """Return new page-backed candidates for the same identity review as signed rows."""
    services = engine.s
    if (not rows and (visual or not query)) or not services.get('_web_merchant_document') or not services.get('BeautifulSoup'):
        return []
    from findzia_price_lab import has_model, storage_sizes, usable_quote, words
    deadline = time.monotonic()+9
    existing = {clean_url(r.get('url')) for r in rows if r.get('price') and usable_quote(r)}
    anchors = set(words(query).split())
    # Historical product links are optional leads, checked against this search
    # and freshly priced. No product needs to be in this directory to qualify.
    siblings = sibling_pages(services,rows,query) if query and not visual else {}
    refresh, more_terms = stores.targeted_terms(query,rows,visual)
    seeds = [u for u in refresh if stores.product_url(u)]
    # A previously signed regular price may omit the payment option.
    for url in dict.fromkeys(clean_url(r.get('url')) for r in rows):
        if url and urlsplit(url).hostname in ('shrwaa.com','www.shrwaa.com') and merchant_url(services,url):
            seeds.append(url)
            if len(seeds)>=6:
                break
    seeds.extend(siblings)
    for (model,size),urls in KNOWN_PAGES.items():
        if any(has_model(model,title) and size in storage_sizes(title) for title in
               [query]+[str(r.get('raw_title') or r.get('title') or '') for r in rows]):
            seeds.extend(urls)
    # Fill gaps even if the provider returns a link already present without a
    # usable price. Reserve at least half the page budget for additional stores.
    def priority(row):
        title = words(row.get('raw_title') or row.get('title'))
        common = len(anchors.intersection(title.split()))
        return (row.get('match_type')=='exact' if visual else False, common)
    hosts = {urlsplit(url).hostname for url in seeds}
    for row in sorted(rows,key=priority,reverse=True):
        if len(seeds)>=7:
            break
        if row.get('market_scope')!='local' and row.get('country')!='kw':
            continue
        if row.get('photo_match_status')=='rejected' or row.get('alternative_visual_status')=='rejected':
            continue
        url = merchant_url(services,row.get('url'))
        if not url or url in existing or urlsplit(url).hostname in hosts:
            continue
        hosts.add(urlsplit(url).hostname)
        seeds.append(url)
    if hints is None:
        hints = {}
    if unavailable is None:
        unavailable = set()
    jobs = {url:schedule(('verified',url),page_offer,services,url) for url in seeds}
    # A targeted search and the first page checks share the same nine-second budget.
    lookups, shopping, codes = [], [], []
    if services.get('_serper_json') and services.get('SERPER_API_KEY'):
        for term in more_terms:
            lang = 'ar' if re.search('[ء-ي]',term) else 'en'
            lookups.append(schedule((term,lang),discover,services,term,lang))
        terms = terms_for(query,rows,visual)
        if terms:
            term,lang = terms[0]
            shopping.append(schedule(('shopping',term,lang),discover,services,term,lang,'shopping'))
        # Search within unpriced local stores, preserving brand/model/size.
        # For a broad query use the variant with the largest coverage gap.
        target_hosts = []
        for url in seeds:
            host = urlsplit(url).hostname
            if host not in target_hosts and not DIRECT.fullmatch(url) and url not in refresh:
                target_hosts.append(host)
        if terms:
            base = terms[0][0]
            if len(terms)>1 and terms[1][0].startswith(base+' '):
                base = terms[1][0]
            # Include merchants with sparse organic coverage, across categories.
            for host in ('mfono.com','www.alfuhod.com'):
                if host not in target_hosts and not any(urlsplit(u).hostname==host for u in existing):
                    target_hosts.insert(0,host)
            codes = merchant_codes(terms[0][0],rows)
            for host in target_hosts[:3 if len(codes)==1 else 4]:
                term = ('site:mfono.com/product/ '+base if host=='mfono.com'
                        else 'site:'+host+' '+base+' KWD')
                lookups.append(schedule((term,'en'),discover,services,term,'en'))
            if codes:
                lookup = ' OR '.join('"'+code+'"' for code in codes)
                if len(codes)>1:
                    lookup = '('+lookup+')'
                for host,currency in [('mfono.com','"د.ك"'),('www.alfuhod.com','KWD')]:
                    term = 'site:'+host+' '+lookup+' '+currency
                    lookups.append(schedule((term,'en'),discover,services,term,'en'))
                # Ask the catalogue for a single, exact product code instead
                # of relying on the first size shown on a family page.
                if len(codes)==1:
                    term = 'site:mfono.com '+lookup+' "SKU"'
                    lookups.append(schedule((term,'en'),discover,services,term,'en'))
        for term,lang in reversed(terms):
            lookups.append(schedule((term,lang),discover,services,term,lang))

    def ready(tasks):
        done,_ = wait([f for f in tasks if f],timeout=max(0,deadline-time.monotonic()))
        for f in tasks:
            if f in done and not f.cancelled() and not f.exception() and f.result():
                yield f.result()

    # Give each store one slot before checking additional colours at that store.
    by_host, observations = {}, {}
    def collect(tasks):
        for found,cards in ready(tasks):
            if catalog is not None:
                catalog.extend(cards)
            for url,quotes in found.items():
                if quotes:
                    observations.setdefault(url,[]).extend(quotes)
            yield found
    for urls in collect(lookups):
        for url in urls:
            if url not in jobs and url not in existing:
                by_host.setdefault(urlsplit(url).hostname,{}).setdefault(url,None)
    for links in by_host.values():
        for link in list(links):
            if link not in observations:
                links[link] = links.pop(link)
    for batch in zip_longest(*[list(values) for values in by_host.values()]):
        for url in batch:
            if url and len(jobs)<14:
                jobs[url]=schedule(('verified',url),page_offer,services,url)
        if len(jobs)>=14:
            break
    for urls in collect(shopping):
        for url in urls:
            if url not in jobs and url not in existing and len(jobs)<16:
                jobs[url]=schedule(('verified',url),page_offer,services,url)
    pages = []
    if not visual:
        try:
            pages = [r for r in recently_verified(services,query) if r['url'] not in existing]
        except Exception:
            pass
    fresh = []
    for page in ready(jobs.values()):
        if page.get('unavailable'):
            unavailable.add(page['url'])
            continue
        if page['url'] in siblings:
            from findzia_price_lab import specs
            sibling_codes,kind,size = siblings[page['url']]
            title = page.get('raw_title') or ''
            if specs(title).get(kind)!={size} or not all(has_model(code,title) for code in sibling_codes):
                continue
        fresh.append(page)
    pages = fresh + pages
    if catalog is not None and codes:
        catalog[:] = recent_cards(codes,catalog,unavailable)
    known = {clean_url(r.get('url')) for r in rows if r.get('country')=='kw'}
    for url,quotes in observations.items():
        host = urlsplit(url).hostname
        if (url in unavailable or url in existing or len({q[0] for q in quotes})!=1
                or (url not in jobs and url not in known and host not in RETAILERS)
                or len(hints)>=20):
            continue
        if url not in known and not (host.endswith('.com.kw') or host in RETAILERS or host=='www.alfuhod.com'):
            continue
        amount,title = quotes[0]
        hints[url] = dict(url=url,raw_title=title,country='kw',market_scope='local',
                          store=RETAILERS.get(host) or host.removeprefix('www.'),advertised_kwd=amount)
    print('LAB RETAIL advertised',len(hints),'unavailable',len(unavailable),flush=True)
    print('LAB RETAIL lookups',len(lookups),'checked',len(jobs),'priced',len(pages),flush=True)
    return pages
