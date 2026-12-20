"""Read product data exposed by public storefronts. No network access or script execution."""
import json
import re
from urllib.parse import unquote, urljoin, urlsplit

from lxml import etree, html

_NUM = re.compile(r'(?<![\d.,])\d{1,10}(?:[.,]\d{1,3})?(?![\d.,])')
_CCY = re.compile(r'\b(?:KWD|SAR|AED|QAR|OMR|BHD|USD|CAD|GBP|EUR|AUD|EGP|JPY|INR|TRY|KRW|SGD|MXN|BRL|CNY)\b', re.I)
_MARKS = {'د.ك':'KWD','د.ك.':'KWD','د.إ':'AED','ر.س':'SAR','ر.ق':'QAR','KD':'KWD','€':'EUR','£':'GBP'}
_CARD = re.compile(r'(?:^|\s)(?:product|product[-_]*(?:card|item|tile|box|block)|(?:item|card)[-_]product|s-product-card|grid-product)(?:\s|$)',re.I)
_DETAIL = re.compile(r'/(?:products?|items?|p|dp|منتج|سلعة)/[^/]+',re.I)
_CATALOG = re.compile(r'/(?:shop|products|collections?|category|catalog|store|متجر|المنتجات|تسوق)(?:/|$)',re.I)


class StoreBlocked(ValueError):
    pass


def text(value, limit=240):
    if not isinstance(value,(str,int,float)) or isinstance(value,bool):
        return ''
    return ' '.join(str(value).split())[:limit]


def image_values(value):
    for obj in value if isinstance(value,list) else [value]:
        if isinstance(obj,dict):
            obj=obj.get('contentUrl') or obj.get('url') or obj.get('src')
        if isinstance(obj,str) and obj.strip():
            yield obj.strip()


def money(value,currency=''):
    raw=text(value,100).translate(str.maketrans('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹٫','01234567890123456789.'))
    raw=raw.replace('٬','')
    code=text(currency,8).upper()
    if not code:
        match=_CCY.search(raw)
        code=match.group().upper() if match else next((v for k,v in _MARKS.items() if k in raw.upper()),'')
    # Never turn an ambiguous range, discount or an unknown currency into a local price.
    if not re.fullmatch('[A-Z]{3}',code):
        return '',''
    if re.fullmatch(r'\d{1,3}(?:,\d{3})+\.\d{1,3}',re.sub(r'[^0-9.,]','',raw)):
        raw=raw.replace(',','')
    nums=_NUM.findall(raw)
    if len(nums)!=1 or '%' in raw or '-' in raw or '،' in raw or '–' in raw:
        return '',code
    num=nums[0]
    if ',' in num and len(num.split(',')[1])==3:
        return '',code
    price=num.replace(',','.')
    return (price if float(price)>0 else ''),code


def parse_page(raw,base,external):
    """Return products, possible next catalog pages and links to individual products."""
    rows,more,links,categories=[],[],[],[]
    seen=set()

    def resolve(src,local=False):
        if not isinstance(src,str) or len(src)>2048 or not src.strip() or src.strip().startswith('#'):
            return ''
        try:
            url=urljoin(base,src.strip()).split('#')[0]
            if url.startswith('http://'):
                url='https://'+url[7:]
            host,_=external(url)
            if local and host.removeprefix('www.')!=external(base)[0].removeprefix('www.'):
                return ''
            return url
        except (ValueError,UnicodeError):
            return ''

    def follow(src,target):
        url=resolve(src,True)
        if (url and url!=base and len(target)<100 and url not in target
                and not re.search(r'(?:add[-_]to[-_]cart|add-to-cart|checkout|logout|/cart\b)',url,re.I)):
            target.append(url)

    def add(name,image,value='',currency='',link=None):
        name=text(name,90)
        if len(name)<2:
            return
        photo=next((url for src in image_values(image) if (url:=resolve(src))), '')
        if not photo and link:
            follow(link,links)
            return
        key=(name.casefold(),photo)
        if key in seen or len(rows)>=100:
            return
        seen.add(key)
        price,code=money(value,currency)
        rows.append(dict(title=name,image=photo,price=price,currency=code,description=''))

    def structured(obj,depth=0,product=False):
        if depth>14 or len(rows)>=100:
            return
        if isinstance(obj,list):
            for entry in obj[:160]:
                structured(entry,depth+1,product)
            return
        if isinstance(obj,str) and product and obj.startswith(('/','https://')):
            follow(obj,links)
        if not isinstance(obj,dict):
            return
        types=obj.get('@type',[])
        types={v.rsplit('/',1)[-1].lower() for v in (types if isinstance(types,list) else [types]) if isinstance(v,str)}
        if 'listitem' in types:
            if 'item' in obj:
                structured(obj['item'],depth+1,True)
            else:
                if obj.get('image') and obj.get('name'):
                    add(obj['name'],obj['image'],obj.get('price'),obj.get('priceCurrency'))
                else:
                    follow(obj.get('url'),links)
            return
        if 'product' in types or (product and not types and ('price' in obj or 'offers' in obj)):
            offers=obj.get('offers') or {}
            if isinstance(offers,list):
                offers=offers[0] if len(offers)==1 else {}
            if not isinstance(offers,dict):
                offers={}
            price=offers.get('price',obj.get('price',''))
            currency=offers.get('priceCurrency') or obj.get('priceCurrency') or obj.get('currency')
            if isinstance(price,dict):
                currency=price.get('currency') or currency
                price=price.get('value','')
            add(obj.get('name') or obj.get('title'),obj.get('image') or obj.get('images') or obj.get('image_url')
                or obj.get('thumbnail'),price,currency,obj.get('url') or obj.get('@id'))
            return
        if product and not types:
            follow(obj.get('url') or obj.get('@id'),links)
        for key in ('@graph','mainEntity','itemListElement','hasVariant','products','items','results','data',
                    'props','pageProps','catalog','collection','edges','node'):
            if key in obj and 'breadcrumblist' not in types:
                structured(obj[key],depth+1,key in ('products','items','results','itemListElement','hasVariant','node'))

    if raw.lstrip().startswith((b'{',b'[')):
        structured(json.loads(raw),product=True)
        return rows,more,links
    if re.match(br'\s*(?:<\?xml[^>]*>\s*)?<(?:rss|feed|urlset)\b',raw,re.I):
        if b'<!DOCTYPE' in raw.upper():
            raise ValueError()
        root=etree.fromstring(raw,etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))
        for item in root.iter():
            if not isinstance(item.tag,str) or etree.QName(item).localname not in ('entry','item','url'):
                continue
            parts={etree.QName(c).localname:c.text for c in item if isinstance(c.tag,str)}
            if 'loc' in parts:
                if _DETAIL.search(parts.get('loc') or ''):
                    follow(parts['loc'],links)
                continue
            add(parts.get('title'),parts.get('image_link'),parts.get('sale_price') or parts.get('price'),link=parts.get('link'))
        return rows,more,links

    tree=html.fromstring(raw,parser=html.HTMLParser(encoding='utf-8',no_network=True))
    for script in tree.xpath('//script[@type or @id]')[:120]:
        kind=script.get('type','').lower().split(';')[0]
        if kind not in ('application/ld+json','application/json') and script.get('id')!='__NEXT_DATA__':
            continue
        try:
            structured(json.loads(script.text or ''))
        except (ValueError,RecursionError):
            continue

    def field(n):
        return n.get('content') or n.get('value') or n.get('data-price') or text(n.text_content())

    # Common product grids and schema.org microdata, including Arabic and lazy-loaded images.
    if not any(r['image'] for r in rows):
        meta={n.get('property') or n.get('name'):n.get('content') for n in tree.xpath('//meta[@content]')}
        if 'product' in (meta.get('og:type') or '').lower() or meta.get('product:price:amount'):
            add(meta.get('og:title'),meta.get('og:image:secure_url') or meta.get('og:image'),
                meta.get('product:price:amount') or meta.get('og:price:amount'),
                meta.get('product:price:currency') or meta.get('og:price:currency'))
            if any(r['image'] for r in rows):
                return rows,more,links
        cards=tree.xpath('//*[@class or @itemtype or @data-product-id or @data-product-name or self::a[@href]]')
        examined=0
        for card in cards[:15000]:
            if len(rows)>=100 or examined>=350:
                break
            detail=card.tag=='a' and _DETAIL.search(card.get('href',''))
            if not (_CARD.search(card.get('class','')) or card.get('itemtype','').endswith('/Product')
                    or 'data-product-id' in card.attrib or 'data-product-name' in card.attrib or detail):
                continue
            examined+=1
            names=card.xpath('.//*[@itemprop="name"]') or card.xpath('.//h1 | .//h2 | .//h3 | .//h4 | .//*[contains(@class,"product-name") or contains(@class,"product-title")]')
            pics=card.xpath('.//img | .//meta[@itemprop="image"]')
            prices=card.xpath('.//*[@itemprop="price" or @data-price]') or card.xpath('.//ins | .//*[contains(@class,"price") and not(contains(@class,"old"))]')
            name=card.get('data-product-name') or (field(names[0]) if names else '') or (pics[0].get('alt') if pics else '')
            price=card.get('data-price') or (field(prices[0]) if prices else '')
            code=card.xpath('.//*[@itemprop="priceCurrency"]')
            images=[p.get(attr) for p in pics[:3] for attr in ('data-src','data-original','data-lazy-src','src','content')]
            for picture in pics[:3]:
                srcset=picture.get('data-srcset') or picture.get('srcset')
                if srcset:
                    images.extend(part.split()[0] for part in srcset.split(',')[:8] if part.strip())
            href=card.get('href') or next(iter(card.xpath('.//a/@href')),None)
            if price or card.get('itemtype') or card.get('data-product-id') or _CARD.search(card.get('class','')):
                add(name,images,price,field(code[0]) if code else card.get('data-currency'),href)
    for anchor in tree.xpath('//a[@href] | //link[@rel and @href]')[:3000]:
        url=resolve(anchor.get('href'),True)
        if not url:
            continue
        path=unquote(urlsplit(url).path)
        if 'next' in anchor.get('rel','').lower().split():
            follow(url,more)
        elif anchor.tag=='a' and _DETAIL.search(path):
            follow(url,links)
        elif anchor.tag=='a' and _CATALOG.search(path):
            follow(url,categories)
    if not rows and not links and tree.xpath('//form//input[@type="password"]'):
        raise StoreBlocked()
    if (not links and not rows) or urlsplit(base).path in ('','/'):
        more.extend(categories[:6])
    return rows,more,links
