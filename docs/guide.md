# Marketplace feature guide

## Local accounts

Run node server.mjs with Node 24 and open http://127.0.0.1:4173. Create an account and list the first item. Click your username to open the dashboard, then Profile & sign out to change your city or sign out. Use a private window for a second account. Propose a price on the first listing, then open Activity and Messages in both windows. Use Refresh activity to load new offers.

Accounts, sessions, listings and conversations use barter-accounts.sqlite. The old public demo database stays separate. Favorites and saved searches sync through the local account database. Sessions expire after 24 hours. This development server uses loopback HTTP. Use test credentials and sample listings only. No real payments occur.

Run node test.mjs to exercise account, trading and message handlers against an isolated in-memory database. Opening index.html directly still runs the separate offline prototype without accounts.
Activity checks for new offers, replies, purchases and messages every five seconds while visible. Select an update to jump to the trade or chat. The inbox shows the newest 25 unread entries. Mark all as read clears all updates through the latest displayed event for your account.
Listings support a searchable description (1,200 characters) and up to five JPG, PNG or WebP photos (1 MB each). Select a preview to set the cover. Open an item to browse the gallery or select the seller to see their available listings.


## Handover and reputation

Open Activity after an agreement. Each participant confirms their part of the handover. After both confirm, either can publish one public rating from 1 to 5 and an optional comment. Look for the average on an item or expand the reviews on the seller page. A confirmed handover records both users' statements and does not verify delivery or payment.

Use My items to edit the title, description or asking price, or withdraw an active listing. Changes close pending offers involving that listing. Withdrawal keeps historical records.

Choose System, Light or Dark in the header or on the sign-in page. The selection is stored per browser origin.


## Discovery

Filter by city, condition, delivery, trade type and price. Price bounds are inclusive and exclude exchange-only listings. Price sorting places unpriced items last. Save up to 30 searches per account and reopen them against current listings. Saved searches store your criteria and sort order, not a snapshot of the results. Offline mode keeps preferences in browser storage.

## Dashboard and privacy

Click your username to see pending decisions, handovers, reviews and active listings. Suggestions prioritize categories you saved, matching cities and recently viewed categories. The dashboard omits your own, unavailable, saved, hidden and recently viewed items from suggestions. The last 12 views stay in this browser per username. Clear history removes those views.

Open another person's listing to hide it or report it. A report also hides the item for you. Restore items and check report status under Manage your feed. Restoring an item does not retract the report.

## Local operator

The report queue is local. These commands require access to the project database. Review a report before taking action. Replace 42 with a pending report ID.

- `node moderate.mjs list` shows the pending reports and their listing details.
- `node moderate.mjs dismiss 42` dismisses that report.
- `node moderate.mjs remove 42` withdraws the item, resolves related reports and closes pending offers involving it.

## Verification

- `node test.mjs` checks handlers and SQLite transactions using isolated data.
- `node http-test.mjs` starts a temporary loopback server and tests account cookies, listings, private messages, competing acceptances, handovers and reviews.
- `node dashboard-test.cjs` checks the dashboard in light and dark themes with simulated responses on Windows with Edge installed.

GitHub Actions runs the first two suites on pushes and pull requests.

## Shipping, cancellations and issues

In Activity, choose **Record shipment** after handing a parcel to the carrier. A sale has one parcel, and a swap has two. Only the recipient can confirm delivery. Use sample references for the demo. Barter does not book a courier, verify tracking or process payments. Pickup trades still require both people to confirm handover.

Either participant can request cancellation before the first dispatch or pickup confirmation. The trade pauses until the requester withdraws or the other party declines or agrees. Agreement reopens the listings. Previously closed offers stay closed.

Use **Report issue** on an accepted trade to pause handover. The other participant can read the issue and reply in Messages. The person who raised the issue can resolve it. The local operator can inspect open cases with `node moderate.mjs issues` and resume a resolved trade with `node moderate.mjs resume 7 "Both members confirmed the parcel arrived"`. Replace the example number and resolution with the actual case details. Resolution resumes handover without confirming receipt or issuing refunds.

Existing trades retain the latest terms available when the revision table was added. Earlier counteroffers cannot be reconstructed.
The [Spring Boot trading API](backend/README.md) runs separately during migration. The Windows launcher continues to use the Node application.

