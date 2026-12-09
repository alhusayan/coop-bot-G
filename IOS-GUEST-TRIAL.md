# Five-search iPhone guest trial

The native app already supports guest searches, but its account screen made the
reviewer credentials appear to be the normal way to try the app. Build 18 makes
guest searching visible and uses the server's remaining search count.

## Policy and API contract

- Native billing requests send `client: "ios"`. The default iPhone offer is five
  searches, configurable with `FINDZIA_IOS_TRIAL_FREE_SEARCHES`. Website trial
  defaults and prices are unchanged.
- `POST /api/billing/guest` retains the existing device identifier and idempotent
  registration. New native grants receive five searches in either pricing mode.
- `POST /api/billing/status` returns the native device/account's actual free
  search count. The wallet total remains separate from search availability.
- `POST /api/billing/guest/status` reads the supplied random device identifier
  without allocating a grant or returning a token, account profile, or paid
  balance. A fresh eligible device gets a preview; used, linked, or erased
  identities retain their actual eligibility.
- Native preview/status fields are `free_searches`, `free_searches_total`,
  `trial_linked`, and `preview`.

## Existing usage and billing

Existing smaller category-limited trials may be increased lazily to five total
searches when the native client refreshes or registers. Previous consumption is
retained, the migration is idempotent and budget checked, and larger legacy
allowances are preserved. The separate design allocation is unchanged.

Cross-cohort account linking retains search consumption that exceeds an older
grant's capacity, so a later allowance increase cannot restore already used
searches. This accounting metadata is removed with its grant during erasure.
Paid balances and review-account grants are unaffected. Existing server-side
reservation, completion, refund, rate-limit and device-erasure protections apply.

The app keeps its existing random Keychain identifier. This is not hardware
fingerprinting or an immutable device identifier. No new public purchase
enablement or secret/configuration rotation is included in this change.
