"""Kuwait shop readers. Only a single purchasable product can supply a quote."""
from decimal import Decimal
import json
import re
from urllib.parse import urlsplit

import findzia_price_local as local
import findzia_price_best as best

SHOPIFY = ('wibi.com.kw','mobile2000.com','990store.com','www.tammstore.com',
           'zayoom.com','itcare.com','digits.com.kw')
WOO = ('www.alphastore.com.kw','mfono.com','gamesq8.com','a1store-kw.com')
NAMES = {'mfono.com':'Mufaddal Fono','ar.mfono.com':'Mufaddal Fono','a1store-kw.com':'A1 Store','xcite.com':'Xcite','kokonano.com':'Kokonano','trikart.com':'Trikart',
         'tammstore.com':'Tamm Store','990store.com':'990 Store','alphastore.com.kw':'Alpha Store',
         'zayoom.com':'Zayoom','eureka.com.kw':'Eureka','itcare.com':'IT Care','digits.com.kw':'Digits',
         'alfuhod.com':'Alfuhod','gamestore.com.kw':'Game Store','gamesq8.com':'Games Q8',
         'blink.com.kw':'Blink','wifi-games-kw.com':'WiFi Games','future.com.kw':'Future',
         'unionelectronics.store':'Union Electronics','astorekw.com':'Astore','gait.com.kw':'Gait'}
PATHS = {
    'mfono.com':r'/product/[a-zA-Z0-9_-]{3,260}/?',
    'ar.mfono.com':r'/product/[a-zA-Z0-9_-]{3,260}/?',
    'eureka.com.kw':r'/products/details/[0-9]{3,10}',
    'xcite.com':r'/(?:ar/)?[\w%-]+/p/?',
    'trikart.com':r'/kwt_(?:en|ar)/[\w%-]+\.html',
    'alfuhod.com':r'/(?:[a-z-]+/)?[\w%-]+\.html',
    'kokonano.com':r'/[\w%-]+-[\w%-]+/?',
    'gamestore.com.kw':r'/(?:ar/)?shop/[\w%-]+-\d+/?',
    'wifi-games-kw.com':r'/(?:ar/)?shop/[\w%-]+-\d+/?',
    'unionelectronics.store':r'/kw/(?:ar|en)/product/[\w%-]+/?',
}


def domain(url):
    return (urlsplit(url).hostname or '').removeprefix('www.')


def direct(url):
    if not url or '?' in url:
        return False
    if best.product(url):
        return True
    host=domain(url)
    if host not in NAMES:
        return False
    path=urlsplit(url).path
    return bool(re.fullmatch(PATHS.get(host,r'/(?:ar/|en/)?(?:collections/[\w%-]+/)?products?/[\w%-]+/?'),path))


def records(data):
    if isinstance(data,list):
        for item in data:
            yield from records(item)
    elif isinstance(data,dict):
        if data.get('@type')=='Product':
            yield data
        elif '@graph' in data:
            yield from records(data['@graph'])


def quote(url, title, sku, amount, image=''):
    host=domain(url)
    return dict(url=url,country='kw',market_scope='local',store=NAMES.get(host,host),
                raw_title=title[:300],card_model=str(sku or '')[:90],price_amount=float(amount),
                price=f'{amount:.3f} KWD',currency='KWD',in_stock=True,price_source='page_dom',
                price_verified=True,price_source_url=url,price_kind='exact',
                product_image=image if isinstance(image,str) and image.startswith('https://') else '')


def parse(soup,url):
    h=soup.find('h1')
    if not h or not h.get_text(strip=True):
        return
    title=h.get_text(' ',strip=True)
    items=[]
    for node in soup.select('script[type="application/ld+json"]')[:16]:
        try:
            items.extend(records(json.loads(node.get_text(),parse_float=str)))
        except (ValueError,TypeError,RecursionError):
            continue
    for n in soup.select('aside,footer,script,style,template,noscript,[hidden],[aria-hidden=true],s,del'):
        n.decompose()
    text=' '.join(str(t) for t in h.find_all_next(string=True,limit=240) if type(t).__name__!='Comment')
    text=' '.join(text.translate(local.DIGITS).split())[:1900]
    box=re.split(r'(?i)related products|frequently bought|customers also|you may also|منتجات مشابهة|قد يعجبك',text)[0]
    cart=local.CART.search(box)
    front=box[:cart.end()] if cart else box
    if local.UNAVAILABLE.search(front) or re.search(r'(?i)نفد|غير متاح|outofstock|discontinued',front):
        return dict(url=url,unavailable=True)
    if not cart or re.search(r'(?i)pre.?order|back.?order|select options|choose options|حجز مسبق|starting from|يبدأ من',front):
        return
    if soup.select_one('form.variations_form, form select[name="id"] option:nth-of-type(2),'
                       'button[name="add"][disabled],button.single_add_to_cart_button[disabled]'):
        return
    if domain(url)=='kokonano.com':
        # Current KWD amount follows the H1. Repayment amounts are below Availability.
        code=re.search(r'(?i)Product Code\s*:\s*([\w./-]+)\s+Availability\s*:\s*In Stock\b',front)
        if not code or code[1].lower() not in title.lower():
            return
        line=re.split(r'(?i)\bBrand\s*:',front[:code.start()])[0]
        cash=local.DISPLAY_PRICE.findall(line)
        if len(cash)==1:
            price=Decimal((cash[0][0] or cash[0][1]).replace(',',''))
            if price>0:
                return quote(url,title,code[1],price)
    if len(items)!=1:
        return
    item=items[0]
    offers=item.get('offers')
    if isinstance(offers,list) and len(offers)==1:
        offers=offers[0]
    if not isinstance(offers,dict) or offers.get('@type')!='Offer':
        return
    for obj in (item,offers):
        if obj.get('url') and local.clean_url(obj['url']).rstrip('/')!=url.rstrip('/'):
            return
    if offers.get('priceCurrency')!='KWD' or (offers.get('itemCondition') or 'NewCondition').split('/')[-1]!='NewCondition':
        return
    if (offers.get('availability') or '').split('/')[-1]!='InStock':
        return
    value=str(offers.get('price',''))
    if not re.fullmatch(r'\d{1,6}(?:\.\d{1,3})?',value) or Decimal(value)<=0:
        return
    def norm(s):
        return ''.join(re.findall(r'\w+',str(s).casefold()))
    if not norm(title) or norm(title)!=norm(item.get('name','')):
        return
    line=re.split(r'(?i)installments?|monthly|per month|/month|أقساط|شهري|split (?:your|in)|payments of',front)[0]
    cash=[Decimal((a or b).replace(',','')) for a,b in local.DISPLAY_PRICE.findall(line)]
    if not cash or min(cash)!=Decimal(value):
        return
    return quote(url,title,item.get('mpn') or item.get('sku'),Decimal(value),item.get('image'))


def read(services,url):
    if not direct(url) or best.product(url):
        return
    doc=services['_web_merchant_document'](url,headers=dict(services.get('HEADERS',{})),
              timeout=(2,4),max_bytes=4200000,max_redirects=0)
    if not doc.get('reason') and doc.get('status')==200 and doc.get('url')==url:
        return parse(services['BeautifulSoup'](doc['text'],'html.parser'),url)
