# Barter

A peer-to-peer marketplace for buying, selling and exchanging items. Two people can propose a swap, negotiate a cash difference and coordinate a handover in the same trade.

[**Try the live demo**](https://barter-jishnu-vn.vercel.app/) · Select **Try a swap** to review a sample offer. No sign-in required. This browser-only preview uses sample data and simulated payments.

[**Open the shared beta**](https://barter-jishnu-vn.vercel.app/live.html) to create an account, post a listing and negotiate with a second account in a private window. Use test details and a unique password. Listings are visible to all members. No money changes hands.

The low-traffic beta runs the Node app on Vercel. Each request uses a temporary SQLite copy from private Blob storage. Writes check the snapshot version before publishing. Concurrent changes can require a retry, even for unrelated listings. Photos are limited to 2 MB combined per listing. For a larger deployment, move photos out of SQLite and use a transactional database service. The local database stays on your machine.

![Barter marketplace with eight illustrated sample listings](docs/light.png)

[Dark theme](docs/dark.png) · [Trading API](backend/README.md) · [Architecture](docs/architecture.md) · [Feature guide](docs/guide.md)

## Run in under a minute

Install Node.js 24. The main application uses built-in Node modules, including SQLite. There are no npm dependencies to install.

```sh
npm start
```

Open [the local app](http://127.0.0.1:4173). On Windows, double-clicking `Start-Barter.cmd` starts watch mode on port 4180 and opens your browser.

**Quick preview** — Open `index.html` directly with the adjacent web folder and demo.js in place. The eight illustrated sample listings run offline. The account version starts empty and stores its own data.

## Try a reciprocal exchange

1. Create an account in a normal browser window and another in a private window. Use sample data and a different username for each.
2. List a bicycle under Sports and select Electronics as the preferred category. List headphones under Electronics on the other account and select Sports. Use the same city and enable pickup on both listings.
3. Select your username to open the dashboard. Under Mutual matches, review the pair and propose an exchange. Nothing is sent until you submit.
4. Open Activity in the other window, counter with a cash adjustment, then accept from the first window. Both listings leave the feed.
5. Confirm handover from both accounts. Each participant can now leave one review.

## Engineering highlights

- **Competing offers.** Accepting a deal reserves all involved listings and closes competing offers in a single transaction. The HTTP test submits two competing approvals and checks for one success and one conflict.
- **Reciprocal matching.** Index a member’s listings by category and desired category. Look up the reverse pair for each candidate. Filter unavailable, hidden and incompatible items before suggesting a trade.
- **Negotiation history.** Each counteroffer advances a revision number. A decision based on stale terms fails instead of silently accepting changed terms.
- **Two-sided fulfillment.** A shipped swap requires two parcel receipts. A dispute pauses handover while keeping the conversation open. Cancellation requires mutual consent before dispatch.
- **Account boundaries.** The server checks participation before allowing chat, decisions, receipts or reviews. Saved searches and favorites belong to individual accounts.

## Implementation status

| Component | Scope |
| --- | --- |
| JavaScript, Node.js 24, SQLite | Working local marketplace, including accounts, photos, filters, chat, reports, reviews and fulfillment |
| Java 17, Spring Boot, PostgreSQL | Separate migration module with sessions, listings, cash bids, swaps, counters, row locking and reservations |
| Browser-only preview | Sample data and local interactions for a quick visual walkthrough |

The browser client uses the Node API. The Java service has its own schema and test suite. Payments are simulated, parcel details are entered manually, and chat uses polling. This project is designed for a local demonstration. Use test credentials and avoid entering real shipping or payment information.

## Verify

| Command | What it exercises |
| --- | --- |
| `npm test` | Isolated SQLite checks and an HTTP trade lifecycle on a temporary loopback port |
| `npm run test:edge` | Windows Edge UI checks in light and dark themes using simulated API responses |
| `mvn -f backend/pom.xml test` | Spring MVC integration test with H2 by default, or a dedicated PostgreSQL test database |

[GitHub Actions](.github/workflows/checks.yml) defines Node and PostgreSQL-backed Java checks for pushes and pull requests. See the [backend instructions](backend/README.md) for database configuration.

