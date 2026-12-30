# Barter trading API

This is the Java 17 migration of the marketplace trading core. The existing website still runs on Node and SQLite. The Java API uses a separate database and session cookie. No existing account data is imported.

## Run locally

Use Maven 3.9 and a dedicated PostgreSQL database owned by the development role. Set BARTER_JDBC_URL, BARTER_DB_USER and BARTER_DB_PASSWORD in your environment. The default JDBC URL is jdbc:postgresql://127.0.0.1:5432/barter. Start from the repository root with `mvn -f backend/pom.xml spring-boot:run`. The API binds to 127.0.0.1 on port 4181. It does not serve the website.

Use `mvn -f backend/pom.xml test` for H2 tests. Set TEST_URL, TEST_USER and TEST_PASSWORD to run the same tests with a disposable PostgreSQL database. The suite writes test data. Never point it at your working database.

## Endpoints

Use JSON bodies for POST requests and preserve the session cookie. Monetary amounts are integer paise. A positive buyerPays amount is paid by the buyer. A negative amount means the seller pays. Only exchange proposals can have zero or negative adjustments.

| Method | Route | Input |
| --- | --- | --- |
| POST | /api/session/register or /api/session/login | handle, password |
| GET or DELETE | /api/session | Read current account or sign out |
| POST | /api/listings | title, city, mode (BUY, SWAP, BOTH), price (null for SWAP) |
| GET | /api/listings | Optional q and offset. Returns up to 50 available listings |
| POST | /api/offers | target UUID, offered UUID or null for cash bids, buyerPays |
| GET | /api/offers | Current account's negotiations |
| GET | /api/offers/{id}/history | All proposals in revision order |
| POST | /api/offers/{id}/counter | revision and buyerPays |
| POST | /api/offers/{id}/accept, decline or withdraw | revision |

## Competing offers

All changes lock affected listings in UUID order and recheck the latest offer after acquiring locks. Acceptance inserts a reservation for each item, removes both from discovery and closes related open offers in one transaction. Each listing can appear in only one reservation. A stale decision returns HTTP 409. The integration test uses a barrier to submit competing decisions from separate threads.

The Java implementation currently stops at reservation. Payment, fulfillment, gallery, messaging and moderation remain in the original prototype. This is a local development service.
