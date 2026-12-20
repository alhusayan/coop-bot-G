# Marketplace provider setup

Only the server route `/api/listings/discover` uses these switches. Leave both disabled until each provider has approved the intended use without paid requests. Store credentials only in backend runtime secrets. Restart after changing them.

| Provider | Enable | Backend credentials |
| --- | --- | --- |
| Shopify Global Catalog | `FINDZIA_MARKET_SHOPIFY_ENABLED=1` | `FINDZIA_MARKET_SHOPIFY_CLIENT_ID` and `FINDZIA_MARKET_SHOPIFY_CLIENT_SECRET` from an [Agent Identity](https://shopify.dev/docs/agents/get-started/authentication) |
| eBay Browse | `FINDZIA_MARKET_EBAY_ENABLED=1` | `FINDZIA_MARKET_EBAY_CLIENT_ID` and `FINDZIA_MARKET_EBAY_CLIENT_SECRET` from approved production keys |

The original Shopify switch must be on. Without a complete Shopify configuration, the existing client remains in use. With credentials, discovery uses a separate client quota and cooldown. A denied token does not trigger an anonymous retry. The default authenticated [Shopify quota](https://shopify.dev/docs/agents/profiles/auth-and-rate-limiting) is shared by catalog operations for that client.

## eBay approval and rollout

Apply for [Browse production access](https://developer.ebay.com/api-docs/buy/buy-requirements.html) and complete the review before enabling the backup. Verify the approved countries, display requirements, attribution and free quota against the agreement. The integration uses direct item links and no affiliate tracking. Production never uses sandbox listings.

Findzia sends the first page's product keywords and destination country to eBay US only if Shopify fails and no usable recent or merchant results are available. The buyer sees the title, image, price, currency and eBay label and follows the link to eBay to purchase. Findzia does not handle eBay checkout. Offers with unknown seller origin appear under Other stores. Normal empty searches, pagination, ads, images submitted by users and account data do not trigger additional eBay calls.

Use a dedicated key. The local budget allows 4,500 Browse attempts per rolling 24 hours on the shared listings volume, recording only timestamps. If the approved quota is smaller, lower the cap before activation. Results are not written to disk. Repeated simultaneous calls can share a request.

## Verification and rollback

Run `python -m unittest tests.test_market_providers tests.test_market_recovery` with mocked providers. Use the Kuwait foldable grill category to check production after approval. Observe aggregate `DISCOVER CATALOG` and `MARKET BACKUP ebay` messages. Never induce a real outage or spend quota on load tests. To roll back either integration, set its enable switch to `0` and redeploy the backend.
