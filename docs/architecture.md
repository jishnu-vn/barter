# Marketplace architecture

## Running application

The browser loads vanilla JavaScript and CSS. The Node HTTP server binds to loopback, authenticates the session and applies rules before updating SQLite. The offline sample bypasses the HTTP server and uses browser storage.

```mermaid
flowchart TD
  UI[Browser] -->|JSON and session cookie| API[Node HTTP server]
  API --> Accounts
  API --> Negotiations
  API --> Fulfillment
  API --> Matching
  Accounts --> DB[(SQLite)]
  Negotiations --> DB
  Fulfillment --> DB
  DB -->|Available listings| Matching
  Operator[Local moderation CLI] --> DB
```

## What happens when two people accept at once?

The Node version opens a SQLite write transaction before validating the revision and availability. A successful acceptance marks the affected items taken and closes any other pending offers involving them. The second request observes the changed state and returns HTTP 409. SQLite serializes writes. This is a deliberate tradeoff for a single-process demonstration.

The [Java module](../backend/README.md) uses a different strategy. It locks the participating rows in UUID order, rechecks the revision, and inserts a reservation keyed by each listing ID. Its integration test uses a barrier to start competing requests from two threads. That test runs against PostgreSQL in the configured CI job.

## Matching and ranking

[matching.mjs](../matching.mjs) builds a hash map from category pairs to the current member’s listings. If a person offers Sports and wants Electronics, the lookup key for a candidate is Electronics and Sports. A shared city enables pickup if both listings support it. Otherwise both must support shipping. Matching is optional and never blocks ordinary offers.

For n listings and k candidate pairs examined, the scan takes O(n + k) time and O(m) additional storage for m eligible listings owned by the member. Large category buckets can still require many comparisons. The dashboard limits results to twelve. General suggestions use separate rules based on city, saved categories and browsing history.

## Source map

| File | Responsibility |
| --- | --- |
| demo.js | Client startup, session state and API synchronization |
| web/ | Catalog, offers, discovery, dashboard, messages, listing forms, theme and handover UI |
| server.mjs | HTTP routing, authorization, negotiation transactions and data access |
| accounts.mjs | Salted password derivation, session lifecycle and profile |
| fulfillment.mjs | Revisions, shipments, disputes and mutual cancellations |
| moderate.mjs | Local review queue and operator decisions |
| backend/ | Independently tested Java migration |

## Limits

The Node API currently returns catalog metadata and reviews in bulk, while loading photos separately. Pagination and more selective queries would be needed for a larger deployment. The account version has no live courier integration, payment settlement, password recovery or production hosting. The earlier [design proposal](../DESIGN.md) includes future components.
