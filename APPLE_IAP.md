# Apple consumable credits

The optional `findzia_apple` adapter adds verified StoreKit delivery alongside the existing web gateways. It does not change Paddle prices or the website payment provider.

Product IDs: `com.findzia.spaces.credits30`, `.credits80`, `.credits180` map to the existing Space Starter/Plus/Pro plans (30/80/180 flexible credits).

Configuration on the primary account API:

- `FINDZIA_IAP_APP_APPLE_ID`: numeric App Store Connect app ID for `com.findzia.spaces`.
- `FINDZIA_IAP_ENABLED=true`: expose production purchases after product/account setup is complete. Default false.
- `FINDZIA_IAP_SANDBOX_MEMBERS`: explicit comma-separated Findzia member IDs for sandbox/TestFlight/review. Preserve existing reviewer IDs when authorizing an additional tester.
- `FINDZIA_IAP_SANDBOX_APPLE_EMAIL_HASHES`: optional, additive comma-separated SHA-256 hashes for specifically authorized Apple private-relay identities. Hash the exact ASCII `privaterelay.appleid.com` address after removing surrounding whitespace and lowercasing it; configure the full 64-character hexadecimal digest. Default empty; malformed entries are ignored. Never place a real address or its configured digest in source, app bundles, or logs.

Sandbox is denied unless the authenticated or transaction-owning member matches an explicitly allowed member ID or the additional Apple identity policy, even when production purchases are enabled. The additional policy queries only that member's stored identity, requires an active Apple-provider account with a nonempty subject, and compares the entire hash of its strict private-relay email. The existing OAuth flow stores email only when Apple's verified identity token marks it verified; profile edits cannot change email, provider, or subject. No request-supplied email, account merging, wildcard, or domain-only authorization is used.

Both purchase context and verified Sandbox transaction delivery use the same eligibility policy. `FINDZIA_IAP_ENABLED=false` can remain in place while a specifically authorized owner or reviewer tests purchases. The additional variable does not replace the existing member-ID list or affect web checkout. Valid Apple verifier configuration is still required; this allowance cannot repair a missing app ID or verifier setup. Arrange reviewer access before submitting an app.

POST `/api/billing/apple/context` and `/transactions` require a first-party Origin and valid account Bearer session. The app uses a server-issued stable UUID as StoreKit appAccountToken. Signed product identity determines credits; price/currency may vary by storefront and is not trusted as a client input. Transaction IDs are unique within their Apple environment. Grant insertion, ledger insertion and refund tombstones use the same SQLite transaction.

Configure App Store Server Notifications V2 (production and sandbox) at `https://api.findzia.com/api/billing/apple/notifications`. The route verifies both outer and nested Apple JWS data; refund/revoke removes the remaining balance of that grant. Configure and test notifications before opening sales. Other notifications do not mint consumable credits. Unfinished app transactions recover on launch/foreground/sign-in; delivery precedes StoreKit finish.

The official Apple Python server library is pinned to 3.1.2 (includes the OCSP freshness fix). Public Apple roots and source URLs/checksums are bundled under `apple-roots`. No client-side receipt trust, API private key or secret in the app. Local Xcode StoreKit test signatures are rejected.

Run `python3 -m unittest test_findzia_apple test_space_credits`. Actual Apple sandbox purchases and notification delivery still require a configured App Store Connect app and device/TestFlight testing.
