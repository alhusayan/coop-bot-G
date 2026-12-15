# Merchant catalog (Free Shopping v2)

No external API or network requests are made by the lookup. Existing /api/free-shopping is unchanged in response format; /api/free-shopping/v2 returns approved first-party listings plus licensed merchant offers in the selected market (maximum 12). Merchant rows include kind=merchant, merchant, url, image and updated_at. The iOS client must distinguish seller listings and feed offers. Prices are feed snapshots, not live verified prices. No auto-upgrade, billing or paid fallback. No sample/test data is loaded in production.

The CLI accepts authorized CSV feeds (including common Awin/Google column names) only. Merchant/operator permission must cover storage, images, prices, app and market. Do not repurpose restricted search-provider caches, scrape stores, or use data for model training. Use a fresh confirmed snapshot timestamp, TTL allowed by the feed contract (1–48 hours), and a country-specific price/currency. Refresh and remove revoked feeds as required before enabling the feature for public users. The current importer is manual; no paid service or automatic feed retrieval is enabled. To remove a source, an authorized operator must remove its rows and corresponding FTS entries in one transaction; expiry is also enforced on read.

Example CLI (with an actual approved file on the existing persistent volume):

    python -m findzia_merchant_catalog --csv /data/approved-feed.csv --source merchant-kw --market KW --merchant 'Approved merchant' --ttl-hours 6 --snapshot-at <verified_unix_timestamp> --authorized

No real authorized merchant feed credentials were found in the existing environment. This PR prepares the index and API; it does not claim commercial coverage or affiliate approval. Awin is a candidate source after registration and permissions. Do not submit the new app until a real feed is loaded and tested, the refresh/revocation process is operational, and native review/privacy tests are complete.
