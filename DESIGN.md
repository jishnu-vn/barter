# Barter technical design

## Architecture

A React and TypeScript client uses one Spring Boot REST API. Spring Security identifies the caller. PostgreSQL stores the trade history. Keeping offers and listings in one database lets one transaction reserve both items together.

| Spring module | Responsibility |
| --- | --- |
| Accounts | Registration, login, profile and permissions |
| Catalog | Listing ownership, photo references, filters and saved items |
| Trading | Offer revisions, reservations, handover and disputes |
| Payments | Checkout, provider events and refunds |
| Delivery | Private shipping details and parcel tracking |
| Messaging | Participant-only chat and WebSocket updates after commit |

Start with PostgreSQL search and pagination. Add caching only if measurements show a need. Cloudinary and Razorpay test mode are proposed integrations. Live payments require a separate decision on payouts, refunds and provider support.

## PostgreSQL model

Use UUID primary keys and UTC timestamps. Each field ending in _id references the corresponding entity unless marked external. Monetary values use integer paise.

| Table | Main columns and constraints |
| --- | --- |
| users | id, email unique after normalization, password_hash, display_name, city |
| listings | id, owner_id, title, category, condition, city, pickup, shipping, status. Require at least one delivery mode |
| photos | id, listing_id, storage_key, position. Unique listing and position |
| saves | user_id, listing_id as composite primary key |
| offers | id, requested_listing_id, offered_listing_id, status, current_revision. Require distinct listings and owners |
| revisions | offer_id and revision as primary key, author_id, mode, payer_id, amount_paise. Zero requires no payer. Positive requires a participant as payer |
| trades | id, offer_id unique, revision, status. Composite foreign key to the agreed revision |
| reservations | listing_id as primary key, trade_id. One row per reserved item |
| payments | id, trade_id, external_order_ref unique, amount_paise, status |
| payment_events | external_event_ref as primary key, payment_id, received_at |
| handovers | trade_id and recipient_id as primary key, tracking_ref, dispatched_at, received_at |
| messages | id, offer_id, sender_id, body, created_at |

~~~mermaid
erDiagram
  USERS ||--o{ LISTINGS : owns
  LISTINGS ||--o{ OFFERS : requested
  LISTINGS ||--o{ OFFERS : offered
  OFFERS ||--|{ REVISIONS : records
  OFFERS ||--o| TRADES : creates
  TRADES ||--o{ RESERVATIONS : holds
  LISTINGS ||--o| RESERVATIONS : locks
  TRADES ||--o{ PAYMENTS : attempts
  TRADES ||--|{ HANDOVERS : tracks
~~~

Index listings by (status, city, category, created_at, id), offers by each listing ID with status, and messages by (offer_id, created_at). Store addresses separately with access limited to the relevant trade participants during shipping.

## First API routes

| Method and route | Rule |
| --- | --- |
| POST /users and POST /sessions | Register and sign in |
| POST /listings | Derive owner from the session |
| GET /listings | Return available items with filters and a pagination cursor |
| POST /offers | Caller owns the offered item. Both items support the chosen mode |
| POST /offers/{id}/revisions | Only the other participant may counter the latest revision |
| POST /offers/{id}/accept | Require expected revision and the other participant's approval of the author's terms |
| POST /offers/{id}/decline | Recipient ends negotiation |
| POST /offers/{id}/withdraw | Latest author ends negotiation |
| POST /trades/{id}/receipts | Record only the caller's receipt, once |

## How acceptance prevents double trading

1. Begin a transaction. Lock both listing rows in ascending ID order, then the offer. Use this order for competing operations.
2. Recheck ownership, availability, mode, caller, open status and revision. Reject stale terms with HTTP 409.
3. Create a trade and insert two reservation rows. The primary key on listing_id prevents a second active reservation even if application checks fail.
4. Mark both items reserved and the offer accepted. Commit together. Other offers involving those items become ineligible. Refresh clients after commit.
5. Start checkout outside the transaction if cash is due. Only a verified provider event matching order, currency and amount unlocks handover. Process duplicate events once.

Even swaps enter handover immediately. Lock the trade when recording receipts. After both receipts, mark both listings traded, remove reservations and complete the trade atomically. Before payment or dispatch, a confirmed cancellation can release both items. Pending payment needs reconciliation first. Paid cancellations, late payments and missing parcels require review before release.

## Acceptance tests

- Submit two simultaneous acceptances involving the same bicycle against real PostgreSQL. Exactly one succeeds and the losing offer's other item remains available.
- Counter at ₹1,800 then try accepting the ₹1,500 revision. Expect 409 and no reservations.
- Reject self-trades, third-party acceptance, unsupported shipping and negative amounts.
- Replay a payment notification. Verify one transition. A mismatched amount never enables handover.
- Confirm receipt twice from one account. The trade stays open until the other participant confirms.

## Interface guidelines

### Browse first

Open directly to available items. Put search, city and a visible **List an item** action above the results. Keep category, condition and delivery filters nearby. Show active filters with individual remove controls and Clear all. Back navigation restores the query, filters and scroll position.

Use Browse as the default and Swipe as an optional view of the same results. Give Swipe visible Save, Skip and Undo buttons and keyboard controls. Saving is private and never sends an offer.

Use a compact desktop header. On mobile keep Browse, Saved, List, Offers and Messages within thumb reach, with Profile in the header. Show text labels alongside icons. Keep filters in a sheet with a result count and an explicit apply button.

### Visual direction

Let item photography lead. Use consistent 4:3 thumbnails and show the uncropped image on detail pages. Use a warm white background, charcoal text, deep teal actions, a readable sans serif and consistent spacing in multiples of 4 px. Reserve strong color for actions and meaningful status changes.

Each result shows photo, title, condition, city, delivery options and a save control. Avoid promotional hero sections, decorative gradients, floating panels, excessive badges and invented activity metrics. Keep the first row of items visible on arrival.

### Make a trade easy to verify

On the listing page, show condition, delivery choices and owner information near **Make an offer**. If the visitor has no listing, let them create one and return to the same offer.

Use a review screen before sending or accepting. From Ravi's perspective the agreed terms read as follows.

| You give | You receive | You pay | Handover |
| --- | --- | --- | --- |
| Headphones | Bicycle | INR 1,800 | In person |

Stack these labels and values on narrow screens. Meera sees the reversed items and **You receive INR 1,800**. For even swaps show **No cash involved**. Highlight changed terms on counters. Separate accepting an offer from paying. Show whose turn it is and the next available action.

### Checks before release

- Test at 360, 768 and 1440 px, with long titles, missing photos and enlarged text. No clipped controls or horizontal page scrolling.
- Support keyboard-only navigation, visible focus, named controls, 44 px touch targets and at least 4.5:1 contrast for normal text. Pair status colors with words.
- Provide loading, empty, offline, unavailable and retry states. Preserve typed content after errors. If an offer changes during review, show the new terms and require a fresh decision.
- Ask a first-time tester to find an item, save it, return and make an offer without coaching. Before confirming, ask them to identify both items, who pays whom and how the exchange happens. Revise any step that causes confusion.

## Direct sales

The local demo supports exchange only, sell only and dual-purpose listings. For the backend, require a positive asking price in paise for sale-enabled listings. Direct purchases and price proposals have no offered listing. Store the buyer ID and agreed amount explicitly. A proposal leaves inventory available. On acceptance or checkout, reserve the target through the same reservation table as exchanges, expire conflicting proposals and verify payment before handover. A direct sale needs one buyer receipt. The demo simulates confirmation locally and skips payment processing.
