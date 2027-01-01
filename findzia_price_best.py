"""Best Al-Yousifi Kuwait. Category pages supply links only, never prices."""
import re
import os
import time
import threading
from concurrent.futures import Future
from decimal import Decimal
from html import unescape
from urllib.parse import urljoin, urlsplit

import requests

from findzia_choice_identity import normalized, contains
from findzia_price_local import DIGITS, DISPLAY_PRICE, CART, UNAVAILABLE, clean_url

# Known product locations are leads only. No stock or amount is stored here.
DIRECTORY = {
    'tn-75w84cgu': 'https://best.com.kw/ar/product/TN-75W84CGU/Panasonic-75-inch-QLED-UHD-4K-Google-TV---TN-75W84CGU',
}
_PRODUCT = re.compile(r'https://(?:www\.)?best\.com\.kw/(?:ar|en)/product/([A-Za-z0-9_-]{3,50})/[\w%-]+/?')
_CATEGORY = re.compile(r'https://(?:www\.)?best\.com\.kw/(?:ar|en)/c/[\w-]+/?')
_SKU = re.compile(r'\bSKU\s*[:：#]?\s*([a-z0-9_-]{3,50})\b', re.I)
_SOLD = re.compile(r'غير\s*مت[وا]|نفد|نفذ|غير متاح|unavailable|not available|pre.?order|back.?order|حجز مسبق',re.I)
_STOCK = re.compile(r'الكمي[ةه]\s+متوفر[هة]|متوفر في المخزون|\bin stock\b|\bquantity available\b',re.I)
_DIVIDER = re.compile(r'\b(?:instalments?|installments?|monthly|per month|starting from)\b|'
                      r'أقساط|اقساط|تقسيط|قسط|شهري|ابتداء|يبدأ من',re.I)


def product(url):
    return _PRODUCT.fullmatch(url or '')


def _compact(text):
    return ' '.join(re.sub(r'[\u200f\u200e\u061c\u200b]', '', text).translate(DIGITS).split())


def parse(url, title, text):
    match = product(url)
    if not match:
        return
    title = _compact(title)
    code = match[1]
    if not title or not contains(normalized(title),code.lower()):
        return
    body = _compact(text)
    sku = _SKU.search(body)
    if not sku or sku[1].lower()!=code.lower():
        return
    box = re.split(r'(?i)extra warranty|extended warranty|ضمان إضافي|منتجات مشابهة|related products|you may also like',
                   body[sku.end():sku.end()+1200])[0]
    cart = CART.search(box)
    if UNAVAILABLE.search(box) or _SOLD.search(box):
        return dict(url=url,unavailable=True)
    if not cart or _SKU.search(box) or not _STOCK.search(box[:cart.start()]):
        return
    cash = _DIVIDER.split(box[:cart.start()])[0]
    if re.search(r'(?i)\b(?:deposit|cashback|coupon|down payment|from|up to)\b|دفعة|كوبون|كاش باك|حتى',cash):
        return
    prices = [Decimal((a or b).replace(',','')) for a,b in DISPLAY_PRICE.findall(cash)]
    if not 1<=len(prices)<=2 or prices[0]<=0:
        return
    if len(prices)==2 and prices[0]!=prices[1]:
        # The second amount is the old price only if the stated discount agrees.
        pct = re.findall(r'(?<![.\d])(\d{1,2})\s*[%٪]',cash)
        if prices[1]<=prices[0] or len(pct)!=1 or abs((1-prices[0]/prices[1])*100-int(pct[0]))>=1:
            return
    elif re.search(r'\d+\s*[%٪]\s*(?:خصم|off)',cash,re.I):
        return
    price=prices[0]
    return dict(url=url,raw_title=title[:300],card_model=code,store='بست اليوسفي',
                country='kw',market_scope='local',in_stock=True,currency='KWD',
                price_source='page_dom',price_source_url=url,price_verified=True,
                price_kind='exact',price_amount=float(price),price=f'{price:.3f} KWD')


def _render(services,url):
    # Isolated renderer. No public domain, arbitrary targets or API keys.
    if not (product(url) or _CATEGORY.fullmatch(url)):
        return {}
    host=os.getenv('FZ_BEST_HOST','')
    if host!='findzai-best-reader.railway.internal':
        return {}
    with requests.Session() as client:
        client.trust_env=False
        response=client.get('http://'+host+':8080'+urlsplit(url).path,
                            timeout=(2,24),allow_redirects=False)
    if response.status_code!=200 or len(response.content)>100000:
        print('LAB BEST render',response.status_code,flush=True)
        return {}
    data=response.json()
    if _CATEGORY.fullmatch(url):
        return {'links':data.get('links',[])}
    if data.get('canBuy') is not True:
        if UNAVAILABLE.search(data.get('text','')) or _SOLD.search(data.get('text','')):
            return {'unavailable':True}
        return {}
    return {'metadata':{'title':data.get('title','')},'text':data.get('text','')}


# Several search channels can supply the same product in the same request.
# Only the leader loads the page. An empty result expires sooner than an offer.
_lock=threading.Lock()
_pending={}


def read(services,url):
    m=product(url)
    if not m or re.search(r'(?i)%(?:2e|2f|5c)',url):
        return
    url=DIRECTORY.get(m[1].lower(),url)
    key=(id(services),url)
    with _lock:
        now=time.monotonic()
        for k,(future,expiry) in list(_pending.items()):
            if expiry<=now and future.done():
                del _pending[k]
        pair=_pending.get(key)
        if not pair:
            future=Future()
            _pending[key]=(future,now+45)
    if pair:
        return pair[0].result(timeout=32)
    result=None
    try:
        result=_read_once(services,url)
        return result
    except Exception as exc:
        print('LAB BEST reader',type(exc).__name__,flush=True)
    finally:
        with _lock:
            _pending[key]=(future,time.monotonic()+(45 if result else 6))
            future.set_result(result)


def _read_once(services,url):
    try:
        doc=services['_web_merchant_document'](url,headers=dict(services.get('HEADERS',{})),
                    timeout=(2,5),max_bytes=3500000,max_redirects=0)
    except (requests.Timeout,TimeoutError):
        doc={}
    if doc:
        if doc.get('reason') or doc.get('status')!=200 or doc.get('url')!=url:
            print('LAB BEST response',doc.get('status'),flush=True)
            return
        soup=services['BeautifulSoup'](doc['text'],'html.parser')
        for tag in soup.select('aside,footer,script,style,noscript,template,[hidden],button[disabled],[aria-hidden=true]'):
            tag.decompose()
        heading=soup.find('h1')
        if heading:
            body=' '.join(str(s) for s in heading.find_all_next(string=True,limit=220) if type(s).__name__!='Comment')
            if _SKU.search(body):
                return parse(url,heading.get_text(' ',strip=True),body)
    # Empty app shell. Fetch the rendered product page once, including its heading.
    try:
        data=_render(services,url)
    except requests.Timeout:
        print('LAB BEST render timeout',flush=True)
        return
    if data.get('unavailable'):
        return dict(url=url,unavailable=True)
    text=data.get('text') or ''
    title=(data.get('metadata') or {}).get('title') or ''
    row=parse(url,title,text)
    print('LAB BEST rendered','sku',bool(_SKU.search(text)),'cart',bool(CART.search(text)),
          'stock',bool(_STOCK.search(text)),'parsed',bool(row),flush=True)
    return row


def lookup(services,codes):
    search=services.get('_serper_json')
    if not codes or not search or not services.get('SERPER_API_KEY'):
        return ''
    code=max(codes,key=len)
    results=search('search',dict(q='site:best.com.kw "'+code+'"',gl='kw',hl='ar',num=8),
                   3.5,purpose='listing_price') or {}
    category=''
    for hit in (results.get('organic') or [])[:8]:
        url=clean_url(hit.get('link'))
        m=product(url)
        if m and m[1].lower()==code:
            return url
        if not category and _CATEGORY.fullmatch(url) and contains(normalized(hit.get('snippet')),code):
            category=url
    if category:
        for link in _render(services,category).get('links',[])[:90]:
            url=clean_url(urljoin(category,unescape(link)))
            m=product(url)
            if m and m[1].lower()==code:
                return url
    return ''


def find(services,term,urls):
    from findzia_price_lab import MEASURE, measure_text, requirements
    codes=[c for c in requirements(MEASURE.sub(' ',measure_text(term))) if not c.isdigit() and len(c)>=5]
    url=next((DIRECTORY[c] for c in codes if c in DIRECTORY),'')
    if not url:
        url=next((u for u in urls if product(u) and (not codes or product(u)[1].lower() in codes)),'')
    if not url:
        url=lookup(services,codes)
    if url:
        row=read(services,url)
        print('LAB BEST', 'unavailable' if row and row.get('unavailable') else 'verified' if row else 'unconfirmed',flush=True)
        return row
