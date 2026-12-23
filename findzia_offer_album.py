"""Original merchant photos for Marketplace previews. No image storage or proxy."""
import asyncio
from collections import OrderedDict
from ipaddress import ip_address
import json
import re
import secrets
import socket
import time
from urllib.parse import urlsplit

import httpx

from findzia_merchant_catalog import https_url


def photos(primary, urls):
    """Preserve provider order and the selected variant. Bound each response."""
    result = dict.fromkeys([primary] if primary else [])
    for raw in urls:
        url = https_url(raw)
        if url:
            result[url] = None
        if len(result) >= 250:
            break
    return list(result)


def product_target(url):
    if not https_url(url):
        return None
    u = urlsplit(url)
    host = u.hostname
    if not re.fullmatch(r'(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}', host):
        return None
    match = re.fullmatch(r'(/(?:[a-z]{2}(?:-[a-zA-Z]{2})/)?)(?:collections/[\w-]+/)?products/([a-zA-Z0-9_%~-]{1,400})/?', u.path)
    if not match or re.search(r'%(?![89a-fA-F][0-9a-fA-F])', match[2]):
        return None
    return host, match[1] + 'products/' + match[2] + '.js'


async def storefront(host, path):
    # Resolve once, pin the connection to a public IPv4 address, and verify
    # TLS against the original host. No user headers, redirects or proxies.
    addresses = await asyncio.get_running_loop().getaddrinfo(
        host, 443, family=socket.AF_INET, type=socket.SOCK_STREAM)
    if not addresses:
        return []
    addr = ip_address(addresses[0][4][0])
    if not addr.is_global or addr.is_multicast or addr.is_reserved:
        return []
    async with httpx.AsyncClient(trust_env=False, timeout=3, follow_redirects=False) as client:
        async with client.stream('GET', f'https://{addr}{path}',
                headers={'Host': host, 'Accept': 'application/json', 'Accept-Encoding': 'identity'},
                extensions={'sni_hostname': host}) as res:
            if res.status_code != 200 or res.headers.get('content-encoding','identity') != 'identity':
                return []
            body = bytearray()
            async for part in res.aiter_raw():
                body.extend(part)
                if len(body) > 1_500_000:
                    return []
    product = json.loads(body)
    if not isinstance(product, dict) or not isinstance(product.get('images'), list):
        return []
    if not product.get('handle') or path.rsplit('/',1)[-1][:-3] != product['handle']:
        return []
    def sources():
        for src in product['images']:
            if not isinstance(src, str):
                continue
            if src.startswith('//'):
                src = 'https:' + src
            elif src.startswith('/cdn/shop/'):
                src = 'https://' + host + src
            if https_url(src) and urlsplit(src).hostname in (host, 'cdn.shopify.com'):
                yield src
    return photos('', sources())


class Albums:
    """Only Shopify products just returned by discovery can request extra media."""
    def __init__(self):
        self.targets = OrderedDict()
        self.slots = asyncio.Semaphore(8)

    def register(self, url):
        target = product_target(url)
        if target is None:
            return ''
        now = time.monotonic()
        while self.targets and (len(self.targets) >= 8192 or next(iter(self.targets.values()))[0] <= now):
            self.targets.popitem(last=False)
        key = secrets.token_urlsafe(18)
        self.targets[key] = (now + 1800, target)
        return key

    async def get(self, key):
        expires, target = self.targets.get(key, (0, None))
        if not target or expires <= time.monotonic() or self.slots.locked():
            return []
        async with self.slots:
            try:
                async with asyncio.timeout(4):
                    return await storefront(*target)
            except (TimeoutError, httpx.HTTPError, OSError, ValueError, RecursionError):
                return []
