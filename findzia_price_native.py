"""Bounded, first-party product searches for the private Kuwait price comparison."""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from html import unescape
import json
import os
import re
import time
from urllib.parse import quote, urlsplit

import requests
import findzia_price_electronics as shops
import findzia_price_hybrid as hybrid
import findzia_price_local as local

_POOL=ThreadPoolExecutor(max_workers=9,thread_name_prefix='kw-storefront')
_RENDER=ThreadPoolExecutor(max_workers=2,thread_name_prefix='kw-js')
_EU=re.compile(r'https://www\.eureka\.com\.kw/products/details/[0-9]{3,10}')


def keyword(term):
    # Send a model identifier or compact product family, never the user sentence.
    from findzia_price_lab import MEASURE, measure_text, requirements, model_words, iphone_label
    if not hybrid.query_for(term,[],False):
        return ''
    codes=requirements(MEASURE.sub(' ',measure_text(term)))
    split_code=re.search(r'(?i)\b(\d{3,5})\s+(bt|anc)\b',term)
    if split_code:
        return ''.join(split_code.groups()).lower()
    ids=[c for c in codes if re.fullmatch(r'[a-z0-9][a-z0-9-]{3,37}',c)
         and not c.isdigit() and re.search('[a-z]',c) and re.search('[0-9]',c)]
    if ids:
        return max(ids,key=len)
    phone=iphone_label(term)
    if phone:
        return phone.lower()
    parts=model_words(MEASURE.sub(' ',measure_text(term)))
    family=re.search(r'\b(?:ipad|matepad|galaxy|redmi|macbook|surface|airpods|pixel|thinkpad|playstation|watch)'
                     r'(?: (?:tab|mini|pro|max|ultra|air|lite|plus|fe|se|series|[a-z]{0,3}\d{1,3}[a-z]?)){1,4}\b',parts)
    return family[0] if family and re.search(r'\d',term) else ''


def parse_eureka(item):
    url=item.get('url','')
    if not _EU.fullmatch(url):
        return
    stock=' '.join(str(item.get('stock','')).lower().split())
    if local.UNAVAILABLE.search(stock):
        return dict(url=url,unavailable=True)
    price=re.fullmatch(r'([0-9]{1,6}(?:\.[0-9]{1,3})?)\s*K(?:W)?D',str(item.get('price','')).strip(),re.I)
    title=' '.join(str(item.get('title') or '').split())
    if (not title or '{{' in title or stock!='in stock' or item.get('cart') is not True
            or not price or Decimal(price[1])<=0):
        return
    return shops.quote(url,title,'',Decimal(price[1]),item.get('image',''))


def render(path):
    host=os.getenv('FZ_BEST_HOST','')
    if host!='findzai-best-reader.railway.internal':
        return []
    with requests.Session() as client:
        client.trust_env=False
        response=client.get('http://'+host+':8080'+path,timeout=(2,26),allow_redirects=False)
    if response.status_code!=200 or len(response.content)>50000:
        print('LAB JS status',response.status_code,flush=True)
        return []
    from findzia_price_mfono import parse
    parser=parse if path.startswith('/product/') else parse_eureka
    return [row for item in response.json().get('results',[])[:3] if (row:=parser(item))]


def detail(url):
    if _EU.fullmatch(url):
        return next((row for row in render(urlsplit(url).path) if row['url']==url),None)


def links(services,host,key,term):
    # Merchant search results are only hints. Recheck the SKU on each product page.
    woo=host in shops.WOO
    if host not in shops.SHOPIFY and not woo:
        return []
    root='https://'+host
    target=root+('/wp-json/wc/store/v1/products?per_page=12&search=' if woo else
                 '/search/suggest.json?resources%5Btype%5D=product&resources%5Blimit%5D=10&q=')+quote(key,safe='')
    doc=services['_web_merchant_document'](target,purpose='api',headers={'Accept':'application/json'},
                                        timeout=(2,4),max_bytes=1250000,max_redirects=0)
    if doc.get('status')!=200 or doc.get('reason') or doc.get('url')!=target:
        return []
    data=json.loads(doc['text'])
    items=data if woo else data.get('resources',{}).get('results',{}).get('products',[])
    options={}
    for entry in items[:12]:
        title=unescape(str(entry.get('name' if woo else 'title') or ''))[:300]
        if woo:
            url=local.clean_url(entry.get('permalink'))
        else:
            handle=entry.get('handle','')
            if not re.fullmatch(r'[a-z0-9_-]{3,340}',handle):
                continue
            url=root+'/products/'+handle
        if not url or urlsplit(url).hostname!=host or urlsplit(url).query or not re.fullmatch(
                r'/products?/[\w-]+/?',urlsplit(url).path):
            continue
        if not hybrid.same_variant(term,dict(raw_title=title,card_model=entry.get('sku',''))):
            continue
        hint=str((entry.get('prices') or {}).get('price') if woo else entry.get('price'))
        order=Decimal(hint) if re.fullmatch(r'[0-9]{1,10}(?:\.[0-9]{1,3})?',hint) else Decimal('Infinity')
        options[url]=(entry.get('is_in_stock' if woo else 'available') is False,order)
    return sorted(options,key=options.get)[:3]


def search(services,host,key,term,until):
    if time.monotonic()>until:
        return []
    if host=='www.eureka.com.kw':
        found=render('/lookup/eureka/'+quote(key,safe=''))
    else:
        found=[]
        for url in links(services,host,key,term):
            if time.monotonic()>until:
                break
            job=local.schedule(('verified',url),hybrid.verify,services,url)
            if not job:
                continue
            try:
                found.append(job.result(timeout=max(0,until-time.monotonic())))
            except Exception:
                continue
    valid=[r for r in found if r and (r.get('unavailable') or
           (hybrid.confirmed(r) and hybrid.same_variant(term,r)))]
    if found:
        print('LAB NATIVE',host,'checked',len(found),'matched',len(valid),flush=True)
    return valid


def start(services,term):
    key=keyword(term)
    if not key or not services.get('app'):
        return []
    jobs=[]
    for host in ('www.eureka.com.kw',)+shops.SHOPIFY+shops.WOO:
        dynamic=host=='www.eureka.com.kw'
        jobs.append(local.schedule(('native',host,term.casefold()),search,services,host,key,
                    term,time.monotonic()+(28 if dynamic else 16),executor=_RENDER if dynamic else _POOL))
    return [f for f in jobs if f]
