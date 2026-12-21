# Marketplace product sources

These settings only affect free Marketplace searches and department browsing. No Serper, wallet or Smart Shopping dependency. All four integrations default to off. Confirm the partner permits display alongside other stores on Findzia and the requested territories before enabling. Do not commit credentials, feeds or tokens.

## Backend configuration

Use the backend service's private environment variables. Each prefix below takes `ENABLED=1` and `MARKETS` as a comma-separated list of approved ISO country codes such as `KW,SA,AE`. Use `*` only with permission covering all 23 Findzia destinations. Restart after editing. Set just that source's ENABLED flag to 0 and restart to disable.

- `FINDZIA_MARKET_ALIEXPRESS_` requires `APP_KEY`, `APP_SECRET` and `TRACKING_ID` for an approved publisher with access to `aliexpress.affiliate.product.query`. Verify the product, affiliate destination and shipping country for each market.
- `FINDZIA_MARKET_AMAZON_` requires Creators API `CLIENT_ID`, `CLIENT_SECRET`, `VERSION` (3.1, 3.2 or 3.3 for the credential) and the matching `TAG_US`, `TAG_GB` etc. for each enrolled storefront. Set `AGGREGATION_APPROVED=1` only after obtaining express prior written approval for this use. Check the applicable comparison rules, lowest new and used price coverage and exact required disclosures in each language against the approval and real responses before enabling. The adapter can only select from prices Amazon supplies.
- Direct Amazon storefronts are US, GB, CA, MX, BR, SA, AE, EG, IT, ES, FR, DE, NL, IN, TR, AU, JP and SG. For KW, BH, QA, OM or KR separately opt in to an approved export source, for example `FINDZIA_MARKET_AMAZON_EXPORT_KW=US` with a US tag and KW in MARKETS. AmazonGlobal eligibility does not guarantee shipping to a specific address.
- `FINDZIA_MARKET_TEMU_` and `FINDZIA_MARKET_SHEIN_` each require fresh licensed catalog exports for individual markets. A referral code alone provides no inventory. There is no scraping or automatic download.

## Import an approved feed

Obtain an in-stock CSV export from the partner. Use UTF-8 with headers `id,title,link,image_link,price,currency,availability,ship_to_country`. Use stable IDs, HTTPS product or approved Awin links, HTTPS images, positive prices in local currency or USD, availability `in_stock` and a two-letter shipping destination. Split exports by destination and use lowercase source IDs. Use the backend's actual persistent database path. Run privately on the host that mounts it.

```sh
python findzia_merchant_catalog.py --db /data/findzia-merchant-catalog.sqlite3 \
  --source temu --merchant Temu --market KW --csv "$APPROVED_CSV" \
  --ttl-hours 12 --snapshot-at "$PARTNER_UPDATE_UNIX_SECONDS" --authorized
```

For SHEIN change the source to `shein` and the merchant to `SHEIN`. Use the provider's verified update time and an allowed lifetime of 1–48 hours. Schedule new imports within that lifetime when delivery is arranged. Expired rows disappear. Each import replaces only the corresponding market and source and removes expired data.

## Verify

Run `PYTHONPATH=tests python -m unittest test_market_partners test_market_providers test_merchant_catalog`. The tests simulate partner responses. Start with one approved market in staging, check a common search and a category, then select Show more twice. Confirm prices, destination, disclosure, stable unique offers and no partner results in an unapproved market. Never generate affiliate clicks for testing. Check for provider errors in backend logs. Enable further destinations only after verifying access and delivery coverage.
