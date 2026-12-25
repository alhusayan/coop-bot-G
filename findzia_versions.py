"""Serve the requested original build, with the preserved experiment under /test.

The original search implementation is unchanged from a332321. Account, payment,
webhook and WhatsApp routes stay on that application. Both search versions use
the same existing credit admission; their provider caches are separate.
"""
import asyncio
import importlib
import os

# Spaces is an owned Findzia frontend. Preserve all existing origins and add only
# its exact production origin before the account and CORS services initialize.
_spaces_origin = 'https://findzia-spaces-production.up.railway.app'
for _name in ('FINDZIA_ACCOUNT_ORIGINS', 'WEB_ALLOWED_ORIGINS'):
    _origins = [x.strip() for x in os.environ.get(_name, 'https://findzia.com,https://www.findzia.com').split(',') if x.strip()]
    if _spaces_origin not in _origins:
        _origins.append(_spaces_origin)
    os.environ[_name] = ','.join(_origins)

import main as original
from findzia_services import install_services
from findzia_service_photo import identify_service
from findzia_listings import install_listings
from findzia_listing_review import classify_published, draft_product, draft_service, translate_listing, review as review_listing
from findzia_spaces_gateway import SpacesImageGateway, PATHS as SPACES_PATHS

_listings = install_listings(original.app, original.COUNTRY_CURRENCIES, original.CURRENCY_DECIMALS,
                             lambda ad: review_listing(ad, key=original.GEMINI_API_KEY, model=original.PHOTO_IDENTITY_MODEL),
                             catalog=getattr(original, "_FZ_ONE_CATALOG", None),
                             translator=lambda ad, langs: translate_listing(ad, langs, key=original.GEMINI_API_KEY,
                                                                            model=original.PHOTO_IDENTITY_MODEL),
                             classifier=lambda items: classify_published(items, key=original.GEMINI_API_KEY,
                                                                         model=original.PHOTO_IDENTITY_MODEL),
                             service_writer=lambda image, lang: draft_service(image, lang, key=original.GEMINI_API_KEY,
                                                                              model=original.PHOTO_IDENTITY_MODEL),
                             writer=lambda image, lang, instagram_hint=None: draft_product(
                                 image, lang, key=original.GEMINI_API_KEY, model=original.PHOTO_IDENTITY_MODEL,
                                 instagram_hint=instagram_hint))
from findzia_review_access import install_review_access
from findzia_account_deletion import install_account_deletion
install_review_access(original.app, original.app.state.findzia_accounts, original.app.state.findzia_credits)
install_account_deletion(original.app, original.app.state.findzia_credits, _listings)
install_services(original.app, original._serper_json, original.COUNTRY_NAMES,
                 lambda: bool(original.SERPER_API_KEY),
                 vision=lambda image: identify_service(image, key=original.GEMINI_API_KEY,
                                                       model=original.PHOTO_IDENTITY_MODEL),
                 safe_get=original._web_safe_get, directory=_listings)

original.CACHE_DB_PATH += '.original-a332321'
# main initializes these at import time, before the version-specific path above.
# Initialize the same schemas on the isolated file before accepting any request.
original._cache_db_init()
original._serpapi_cache_db_init()
original._web_ai_classifier_db_init()
original._ai_db_init()


class VersionRouter:
    def __init__(self, primary):
        self.primary = primary
        self.spaces = SpacesImageGateway(original)
        self.experimental = None
        self.lock = asyncio.Lock()

    async def test_app(self):
        if self.experimental is None:
            async with self.lock:
                if self.experimental is None:
                    module = importlib.import_module('experiment.entry')
                    # One account/credit authority, including admission, refunds,
                    # helpers and device guest credits. Never bypass middleware.
                    module.app.state.findzia_accounts = self.primary.state.findzia_accounts
                    module.app.state.findzia_credits = self.primary.state.findzia_credits
                    self.experimental = module.app
        return self.experimental

    async def __call__(self, scope, receive, send):
        path = scope.get('path', '')
        if scope['type'] == 'http' and path in SPACES_PATHS:
            return await self.spaces(scope, receive, send)
        # The catalog provider validates this pre-existing public agent profile.
        # Keep its registered URL while catalog retrieval itself stays in /test.
        if scope['type'] == 'http' and path == '/.well-known/ucp':
            selected = await self.test_app()
            return await selected(scope, receive, send)
        if scope['type'] != 'http' or not (path == '/test' or path.startswith('/test/')):
            return await self.primary(scope, receive, send)
        target = path[5:] or '/'
        scoped = dict(scope, path=target, raw_path=target.encode('utf-8'))
        # Strip the prefix BEFORE every original middleware sees the request.
        # In particular, credit middleware must see /api/search/stream exactly.
        if target.startswith(('/api/account/', '/api/billing/', '/api/paddle/',
                              '/api/myfatoorah/', '/api/payment', '/api/social/')) or not target.startswith('/api/'):
            selected = self.primary
        else:
            selected = await self.test_app()

        async def tagged(message):
            if message['type'] == 'http.response.start':
                message = dict(message, headers=list(message.get('headers', [])) + [
                    (b'x-findzia-version-scope', b'test'),
                    (b'x-robots-tag', b'noindex, nofollow, noarchive'),
                ])
            await send(message)

        return await selected(scoped, receive, tagged)


app = VersionRouter(original.app)

