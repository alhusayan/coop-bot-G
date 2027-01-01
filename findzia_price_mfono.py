"""Mufaddal Fono. A mobile product page and an indexed card have separate trust levels."""
from decimal import Decimal
from html import unescape
import re
from urllib.parse import urlsplit

import findzia_price_local as local
import findzia_price_electronics as shops

PRODUCT=re.compile(r'https://(?:ar\.)?mfono\.com/product/[a-zA-Z0-9_-]{3,260}/?')
CATEGORY=re.compile(r'https://(?:ar\.)?mfono\.com/(?:product-category|brand|product-tag|shop)/(?:[a-zA-Z0-9_-]+/){0,8}')
NAME='Mufaddal Fono'
_STRIP=re.compile(r'[\u200e\u200f\u061c]')
_AMOUNT=re.compile(r'(?:'+local.CASH+r'\s*('+local.NUMBER+r')|('+local.NUMBER+r')\s*'+local.CASH+r')',re.I)
_EXCLUDE=re.compile(r'(?i)\b(?:pre.?order|backorder|out of stock|unavailable|refurbished|open box|renewed|used|'
                    r'parts|remote|stand for|wall mount|screen protector|case|cover|replacement|sold out|monthly|installment|deposit)\b|نفد|غير متوفر|حجز مسبق')


def clean(s):
    return ' '.join(_STRIP.sub('',unescape(str(s or ''))).translate(local.DIGITS).split())


def parse(data):
    url=data.get('url','')
    if not PRODUCT.fullmatch(url) or not url.startswith('https://mfono.com/') or data.get('heads')!=1:
        return
    if data.get('sold') is True:
        return dict(url=url,unavailable=True)
    title=clean(data.get('title'))
    prices=data.get('prices')
    if (not title or data.get('cart') is not True or data.get('sold') is not False
            or data.get('option') is not False or not isinstance(prices,list) or len(prices)!=1
            or _EXCLUDE.search(title)):
        return
    hit=_AMOUNT.fullmatch(clean(prices[0]))
    if hit:
        price=Decimal((hit[1] or hit[2]).replace(',',''))
        if price>0:
            return shops.quote(url,title,clean(data.get('sku')),price,data.get('image',''))


def mobile(url):
    if not PRODUCT.fullmatch(url) or not url.startswith('https://mfono.com/'):
        return
    from findzia_price_native import render
    path=urlsplit(url).path.rstrip('/')+'/'
    for row in render(path):
        if row['url'].rstrip('/')==url.rstrip('/'):
            return dict(row,url=url,price_source_url=url)


def compatible(term,title):
    from findzia_price_hybrid import same_variant
    from findzia_price_lab import model_words
    if not title or _EXCLUDE.search(title) or not same_variant(term,dict(raw_title=title)):
        return False
    words=set(model_words(term).split())
    # Never invent missing brand, region, colour or generation from search keywords.
    return not ((words & {'tcl','sharp','lg','sony','samsung','panasonic','huawei','xiaomi','jbl',
                          'usa','japan','esim','jetblack','global','international'})-set(model_words(title).split()))


def observation(item,term):
    """Bind a quoted price to one exact listing. A search result never proves stock."""
    url=local.clean_url(item.get('link') or item.get('url'))
    title=clean(item.get('title'))
    snippet=clean(item.get('snippet'))[:950]
    if item.get('inStock') is False or local.UNAVAILABLE.search(clean(item.get('availability'))):
        return
    if PRODUCT.fullmatch(url) and compatible(term,title) and not _EXCLUDE.search(snippet):
        price=local.indexed_cash(item)
        if price:
            return (url,price)
    # A category may have many item names. Require one contiguous title/price/SKU
    # block; never borrow a price from the next listing or from a clipped snippet.
    if not CATEGORY.fullmatch(url):
        return
    for hit in _AMOUNT.finditer(snippet):
        before=snippet[:hit.start()]
        after=snippet[hit.end():]
        name=re.split(r'(?i)add to cart|read more|SKU\s*:\s*[\w-]+|أضف إلى السلة|\.{3}|…',before)[-1].strip(' .|,،·-')
        if (not 4<=len(name)<=220 or _AMOUNT.search(name) or local.EXCLUDE.search(name)
                or not re.match(r'(?i)^[\s.|·,،-]*(?:SKU|رمز تعريف المنتج)\s*[:#]\s*[\w-]{3,36}\b',after)
                or _EXCLUDE.search(after.split('Add to cart')[0][:45]) or not compatible(term,name)):
            continue
        price=float((hit[1] or hit[2]).replace(',',''))
        if price>0:
            return (url,price)


def _coverage(items,key):
    """Count available fields only, without writing customer input or prices to logs."""
    from findzia_choice_identity import contains
    counts=[0]*6
    for item in items:
        snippet=clean(item.get('snippet')).lower()
        for i,b in enumerate((contains(snippet,key),bool(_AMOUNT.search(snippet)),
                'sku' in snippet, 'add to cart' in snippet, bool(PRODUCT.fullmatch(local.clean_url(item.get('link')))),
                bool(re.search(r'(?i)(?:\.\.\.|…).{0,55}'+re.escape(key),snippet)))):
            counts[i]+=int(b)
    return counts


def discover(services,term,key):
    from findzia_price_lab import storage_sizes
    if not key or not services.get('_serper_json') or not services.get('SERPER_API_KEY'):
        return []
    # Use existing search credentials only for a product code or family plus capacity.
    sizes=storage_sizes(term)
    suffix=' '+str(int(max(sizes)))+'GB' if sizes else ''
    base='site:mfono.com "'+key+'"'+suffix
    found=[]
    for n,q in enumerate((base+' "د.ك"',base+' "SKU"')):
        if n and (found or not re.fullmatch('[a-z0-9-]{5,37}',key)):
            break
        data=services['_serper_json']('search',dict(q=q,gl='kw',hl='en',num=15),3,purpose='listing_price') or {}
        hits=[x for x in (data.get('organic') or [])[:15] if isinstance(x,dict)]
        for item in hits:
            match=observation(item,term)
            if match:
                found.append(match)
        print('LAB MF indexed',n,len(hits),'bound',len(found),'fields',_coverage(hits,key),flush=True)
        if not hits:
            break
    return found


def attach(result,observations,unavailable):
    """No effect on winner, count, shipping, indexed offers, or live-store status."""
    if not observations or not result.get('offers') or any(
            shops.domain(o.get('url','')) in ('mfono.com','ar.mfono.com') for o in
            result['offers']+result.get('catalog_offers',[])):
        return
    if any(PRODUCT.fullmatch(u) for u in unavailable):
        return
    entries=[(u,p) for u,p in observations if (PRODUCT.fullmatch(u) or CATEGORY.fullmatch(u)) and p>0]
    if not entries:
        return
    leads=result.setdefault('leads',[])
    existing=[o for o in leads if shops.domain(o.get('url','')) in ('mfono.com','ar.mfono.com')]
    entries.extend((o['url'],o['advertised_kwd']) for o in existing)
    if len({p for u,p in entries})!=1:
        leads[:]=[o for o in leads if o not in existing]
        return
    url,price=min(entries,key=lambda x:not PRODUCT.fullmatch(x[0]))
    if not existing:
        leads.append(dict(url=url,advertised_kwd=price,store=NAME))
        leads.sort(key=lambda o:o['advertised_kwd'])
