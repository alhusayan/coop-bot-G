# Findzia iOS 2.4.0 (17): server preparation

Prepared on 9 December 2026. The user subsequently explicitly approved publishing
the changes to the existing GitHub repository and configuring/deploying the
existing Railway services. These changes are a reviewable implementation, not
evidence of a production deployment or successful App Review. The native source
package must still be built, signed and tested with Xcode on a Mac.

## Why this change is needed

The previous native package offered a privacy support email but no complete
account-deletion operation. Apple reviewers also need a usable account for
features behind Google/Apple sign-in, including the credit-pack purchase flow.
Build 17 adds visible demo sign-in and deletion controls. This backend change
provides their authenticated endpoints and the associated data lifecycle.

## Behavior

- Demo accounts are explicitly provisioned with salted password hashes, normal
  twelve-hour sessions, and a finite initial credit grant. No password is in
  source control or the iOS archive. Deletion disables their credentials and
  leaves only an opaque provisioning marker so a restart cannot recreate them.
- Deletion preparation resolves ownership from the bearer token; the final
  confirmation is bound to that exact session. A guest cannot delete its linked
  parent account. Other accounts on the same device remain separate.
- A durable pending state prevents new account activity while the operation
  settles owned payments, cancels owned website subscriptions, erases owned
  Spaces rooms, revokes retained Apple credentials, and removes account,
  session, listing and credit data. Temporary failures retain a retry path.
- The Spaces request is signed with the existing engine key. Its payload is
  encrypted at rest. Successfully erased room IDs are checkpointed before
  later provider steps, so a prolonged provider outage does not lose the proof
  needed for local photo cleanup.
- Completed receipts retain random cleanup identifiers for 30 days. Minimal
  transaction references and hashed member/device/token markers prevent late
  webhooks or replayed purchases from restoring erased personal data or grants.
- Apple tokens from new OAuth completions are encrypted at rest and revoked
  during deletion. Older accounts without a stored token are deleted and the
  app explains how to disconnect the legacy Apple authorization manually.

## Known operational dependency

An unsettled web payment can still be chargeable after a user closes its tab.
The implementation retains its mapping until the provider proves a terminal
outcome or an owned eligible Paddle transaction is safely canceled. A
MyFatoorah PENDING invoice, ambiguous payment-creation timeout, or unresolved
recurring transaction can therefore keep deletion pending and require provider
reconciliation. There is no guessed expiry or undocumented cancellation API.
Do not describe every deletion as immediate or manually remove a pending fence.

## Deployment sequence after explicit authorization

1. Review and deploy the companion Spaces changes from
   `app-store/space-erasure-dec9` to `experiment/findzia-spaces`. Verify `/healthz`
   advertises `account_erasure: true` and the existing engine key is configured.
2. Review the API changes from `app-store/review-access-dec9` to `main`. Configure
   the variables below using the private prepared credentials, preserving all
   existing values. Keep the Fernet key stable once encrypted records exist.
3. Deploy the API. Verify the new routes with an isolated account and signed
   requests, then test Google/Apple callbacks and demo sign-in on a real iPhone.
4. Use a fresh disposable account for end-to-end deletion; preserve any account
   whose credentials will be given to Apple. Test guest data, pending recovery,
   scoped local cleanup, and old-session denial. Never use the owner's main
   account or a customer's account as a deletion test.
5. Complete actual Apple sandbox purchase and notification tests, configure the
   store's existing products, and only then upload/select native Build 17.

### Prepared variables

| Variable | Purpose |
| --- | --- |
| `FINDZIA_ACCOUNT_DATA_KEY` | New Fernet key for encrypted Apple credentials and deletion payloads |
| `FINDZIA_REVIEW_ACCOUNTS` | Primary and disposable demo accounts, salted hashes, normal 80-credit grants |
| `FINDZIA_IAP_APP_APPLE_ID` | Existing public app ID `6843628069` |
| `FINDZIA_IAP_SANDBOX_MEMBERS` | Exact member IDs of the approved review accounts |
| `FINDZIA_IAP_ENABLED` | `false` for restricted testing; public sales remain a separate release gate |

The initial preparation attempt did **not** stage or change these variables. Automatic
approval review rejected transmitting the sensitive configuration to production
without explicit user authorization. The user's subsequent approval now permits
the normal staging/deployment path; do not change destinations or bypass controls.

Automatic approval review also rejected pushing the companion feature branch
to `github.com/alhusayan/coop-bot-G` without explicit permission to publish the
private source there. Both branches are local commits only; no draft pull
requests were created at that point. The user has now explicitly approved
publishing the branches and activating the proposed server changes.

## Verification limits

Backend verification uses temporary databases and mocked payment/Apple/Spaces
providers. Native package and Swift syntax checks do not run XCTest or compile
against an iOS SDK. Live OAuth, StoreKit, server notifications, signing, TestFlight,
App Privacy, product metadata and App Review remain to be verified separately.

Official references:

- https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion
- https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information
- https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple
