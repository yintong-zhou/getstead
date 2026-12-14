<p align="center">
  <img src="public/brand/getstead-mark.png" width="96" alt="getstead mark">
</p>

<h1 align="center">getstead</h1>

<p align="center">
  A private workspace for your money, investments and property.
</p>

<p align="center">
  <a href="#what-you-can-track">Features</a> ?
  <a href="#run-locally">Getting started</a> ?
  <a href="#verify">Testing</a> ?
  <a href="#how-it-works">Architecture</a> ?
  <a href="#license">License</a>
</p>

getstead brings cash flow, budgets, net worth, investments and condominium costs together in one browser app. It is designed for personal use, with data scoped to the signed-in user. The interface is available in English and Italian.

## What you can track

| Area | Available today |
| --- | --- |
| **Cash flow and budget** | Accounts, categories, movements, transfers, categorisation rules, monthly budgets and recurring expenses. |
| **Net worth** | Account balance checks, assets and liabilities, and a 12-month trend. Investment holdings and property valuations contribute to the total. |
| **Investments** | Instruments, trades, dividends, coupons, manual prices, holdings, allocation and indicative tax estimates. |
| **Property** | Property valuations, ownership shares, condominium tables, instalments and annual costs. |
| **Account** | Private sign-in with optional two-step verification, profile settings and language selection. |

Tax figures are indicative estimates, not tax statements. Investment prices and property values are entered manually. CSV and Excel import, automatic bank connections and investment advice are not currently available.

## How it works

getstead is a full-stack Next.js application built with TypeScript, React and Tailwind CSS. PostgreSQL and Prisma handle persistence; application logic and data access live in `server/`, while `app/` contains pages and API route handlers. Financial amounts use integer cents or decimal arithmetic. Charts come from [Bklit UI](https://ui.bklit.com) and animation from [Motion](https://motion.dev).

| Directory | Purpose |
| --- | --- |
| `app/` | Pages and REST API route handlers |
| `components/` | Interface components |
| `components/charts/` | Bklit UI chart components, vendored from the `@bklit` shadcn registry |
| `lib/` | Shared helpers: class-name merging (`utils.ts`) and motion tokens (`motion.ts`) |
| `server/` | Business logic and data access |
| `db/` | Prisma schema, migrations and runtime grants |
| `public/` | Static assets |
| `docs/` | Project plans and handoffs |

## Run locally

Use Node.js 22.18 or later on the 22.x line, or Node.js 24 or later, and a local PostgreSQL server.

As a local PostgreSQL administrator, create two login roles with different passwords and a database owned by the migration role.

```sql
CREATE ROLE stead_auth_owner LOGIN;
CREATE ROLE stead_auth_app LOGIN;
CREATE DATABASE stead OWNER stead_auth_owner;
```

Set each role's password interactively with `\password stead_auth_owner` and `\password stead_auth_app` in `psql`.

Copy `.env.example` to the ignored `.env.local`, fill in the runtime URL, and set `AUTH_ENCRYPTION_KEY` to 32 random bytes encoded in base64. Generate the key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` and keep it stable. Percent-encode special characters in URL credentials.

Security emails (new sign-in, password changed, email changed (sent to the old address), two-step verification on or off) go through your own [notify-flow](https://github.com/yintong-zhou/notify-flow) Worker, from the server only and after the response. Set `NOTIFY_FLOW_URL` (your Worker's https URL), `NOTIFY_FLOW_API_KEY` (the `nf_…` key for this app, never in a `NEXT_PUBLIC_*` variable) and `NOTIFY_FLOW_APP_NAME=getstead`. Without them the app runs and warns at startup that the emails are off. Upload the custom templates once with `npm run notify:templates`, then check delivery with `npm run notify:smoke -- you@example.com`. Failed sends appear in the admin log as `notify:<template>` with the error code only.

In the ignored `credentials/stead-postgres.env` file, set `DATABASE_ADMIN_URL=postgresql://stead_auth_owner:YOUR_OWNER_PASSWORD@127.0.0.1:5432/stead`.

```sh
npm ci
npm run db:migrate
```

After a successful deploy, `npm run db:migrate` also regenerates the local Prisma client. Restart any running dev server to load it.

Connect to the `stead` database in `psql` as `stead_auth_owner` and run `\i db/grant-runtime.sql` to grant the app role its permissions. Run it again after every migration: it covers authentication and the cash flow tables (no `DELETE` on movements; accounts and categories can be deleted only while nothing references them, and `UPDATE` only on the columns the services change). The runtime uses `DATABASE_URL`. Prisma Migrate and owner commands use `DATABASE_ADMIN_URL` for administrative access. Keep the administrative URL in the migration or provisioning environment when deploying the app.

```sh
npm run auth:owner -- create
npm run dev
```

Enter the getstead email and password in the interactive owner command. Sign in with your email and password. To enable two-step verification, open Profile and settings, re-enter your password, add the setup key to a time-based authenticator, and enter its six-digit code. If you lose the authenticator, run `npm run auth:owner -- reset` locally. This replaces the getstead password, revokes sessions, and resets the authenticator enrollment.

To make an account an admin, run `npm run auth:owner -- promote` and enter its email. The admin area (Profile menu → Admin, or `/en/admin`) opens only once the account has two-step verification enabled. From there you can create users, reset passwords, disable or enable accounts, and read the error and security log.

Open [getstead in English](http://127.0.0.1:3000/en) or [getstead in Italian](http://127.0.0.1:3000/it) for the public home page; the signed-in app starts at `/en/overview`. Use the same loopback hostname as `APP_ORIGIN`.

The home page is prerendered, so `APP_ORIGIN` must be the public origin at build time: canonical links, the sitemap, `robots.txt` and the share image read it. The waitlist (`POST /api/waitlist`) stores one row per email in `stead_waitlist`; the app role can only insert, so read the list on the owner connection. Set `PRIVACY_CONTACT_EMAIL` so the privacy notice shows a contact address before the waitlist goes live.

## Verify

```sh
npm run lint
npm run typecheck
npm run test
npm run build
```

For integration tests, create a separate local database named `stead_auth_test`. Set `DATABASE_ADMIN_URL` to its owner connection URL for the `npm run db:migrate` command. Put the same URL in `DATABASE_URL` and a separate `AUTH_ENCRYPTION_KEY` in `.tmp/stead-auth-test.env`. Run `npm run test:postgres` to exercise the auth flow and the cash flow services with two synthetic users.

The cash flow suite creates its users through `DATABASE_ADMIN_URL` and runs the services through `DATABASE_URL`. Point `DATABASE_URL` at the least-privilege runtime role (after `db/grant-runtime.sql`) and the suite also checks the grants; the authentication suite needs a role that can create users, so run it with the owner URL.

### Disposable local PostgreSQL with Docker

```sh
docker run -d --name stead-test-pg -e POSTGRES_PASSWORD=admin_pw -p 127.0.0.1:55432:5432 postgres:17-alpine
docker exec -i stead-test-pg psql -U postgres -c "CREATE ROLE stead_auth_owner LOGIN PASSWORD 'owner_pw'" -c "CREATE ROLE stead_auth_app LOGIN PASSWORD 'app_pw'" -c "CREATE DATABASE stead_auth_test OWNER stead_auth_owner"
```

Write `.tmp/stead-auth-test.env` with `DATABASE_ADMIN_URL=postgresql://stead_auth_owner:owner_pw@127.0.0.1:55432/stead_auth_test`, the runtime URL `DATABASE_URL=postgresql://stead_auth_app:app_pw@127.0.0.1:55432/stead_auth_test`, `APP_ORIGIN=http://127.0.0.1:3100` and a fresh `AUTH_ENCRYPTION_KEY`. Then:

```sh
node --env-file=.tmp/stead-auth-test.env node_modules/prisma/build/index.js migrate deploy
docker exec -i stead-test-pg psql -U stead_auth_owner -d stead_auth_test < db/grant-runtime.sql
node --env-file=.tmp/stead-auth-test.env --test server/cash-flow/postgres.integration.ts
```

To try the app against it, run `npm run build` and `node --env-file=.tmp/stead-auth-test.env node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100`. Remove the database with `docker rm -f stead-test-pg`.

## Charts and motion

The cash flow bars (`components/cash-flow-chart.tsx`), the net worth and investments trend (`components/trend-card.tsx`) and the investment allocation donut (`components/investments/investments-view.tsx`) use Bklit UI components. Amounts reach the charts as integer cents and are formatted only for display, in axis labels, tooltips and the text alternative. Budget limits stay native `<progress>` bars.

Bklit is not an npm package: its sources are copied into `components/charts/` with the shadcn CLI, using the `@bklit` registry declared in `components.json`. To add a chart type, run `npx shadcn@latest add @bklit/<name>`, for example `npx shadcn@latest add @bklit/line-chart`. Review the diff afterwards: the CLI can overwrite shared files such as `lib/utils.ts`, and it appends its `--chart-*` variables to `app/globals.css`, which must be mapped back to the brand palette. The folder is excluded from ESLint because the upstream code fails the `react-hooks/refs` rule. The monthly flow report (`components/cash-flow/flow-report.tsx`) uses the Sankey chart, added by copying only `components/charts/sankey/` (the CLI would have overwritten seven shared files) and installing `d3-sankey`; `sankey-node.tsx` has a local `formatValue` prop, because upstream prints "<n> sessions" under each node. One local change is documented in `area-chart.tsx`: a `yDomainOverrides` prop, so a steady series is not squashed against the top of a zero-based axis.

Motion (`motion/react`) is configured once in `components/motion-provider.tsx` with `reducedMotion="user"`. The easing curve, durations and rise distance live in `lib/motion.ts`; `components/page-enter.tsx` fades each page body in once. Animate only `transform` and `opacity`.

## Naming

The product and package are called **getstead** (interface, page titles, cookies `getstead_session` and `getstead_login_challenge`, package name, brand files). Some internal identifiers keep the original `stead` prefix on purpose, because changing them would need a data migration or would make stored data unreadable: the PostgreSQL tables, enums and roles (`stead_*`), the key-derivation and rate-limit context strings in `server/auth/crypto.ts` and `server/cash-flow/text-crypto.ts` (they protect encrypted text already in the database), and local development names such as `credentials/stead-postgres.env`, `.tmp/stead-auth-test.env` and the test database `stead_auth_test`. Renaming the cookies signs everyone out once.

## Profile

The person icon opens a menu with profile settings, language and sign-out. Open `/en/profile` or `/it/profile` to set an optional display name, change email or password, or switch language. Two-step verification is off by default. Enable it with your current password and an authenticator code, or disable it with your current password and a fresh code. Both changes sign out your other sessions. Email and password changes require the current password. A password change revokes other sessions and pending login challenges, keeping the requesting session. The authenticated API exposes `GET` and `PATCH /api/profile`, `POST /api/profile/email` `POST /api/profile/password` and `POST /api/profile/totp`. After applying the profile migration, rerun `db/grant-runtime.sql`: its three new runtime-role column grants allow updating only `email`, `password_hash` and `display_name`, alongside the existing MFA grants.

## Net worth (M2)

Open `/en/net-worth` or `/it/net-worth` to see assets, liabilities, net worth, the change since the previous month end, and a 12-month trend. Balances use signed integer EUR cents: amounts owed are negative, assets sum positive account balances, and liabilities show the magnitude of negative balances. Card and debt accounts default to an owed balance in the form; you can change that for credit balances.

A balance check records an account's **end-of-day** balance. For a date D, getstead uses the latest check on or before D and adds non-voided movements strictly after the check date through D. Movements on the check date are already included. With no check, movements accumulate from zero. Transfer legs count toward account balances. A check for the same account and date replaces its balance; editing movements, replacing checks, or deleting checks recomputes history. No frozen snapshots are stored.

The trend uses each month end for the last 12 months and today for the current month, following Europe/Rome. Archived accounts remain included; record a zero check when closing one. An archived account with a remaining balance is flagged. Investment valuation, property values, and CSV import are outside M2.

The authenticated API is `/api/net-worth` (GET totals and history), `/api/net-worth/balances` (GET the most recent 100 checks, ordered by date then ID descending; POST a check, returning 201 on creation or 200 on replacement with the same check body), and `/api/net-worth/balances/:id` (DELETE). Mutations require the same-origin `Origin` header. After applying the M2 migration, run `db/grant-runtime.sql` again: the runtime role can read, insert, delete, and update only `balance_cents` on checks. The cash flow PostgreSQL integration suite also verifies M2 runtime grants, cross-user rejection, and historical recalculation.

### Account types and pension funds

Every account has a built-in base type (`CHECKING`, `SAVINGS`, `CARD`, `BROKERAGE`, `CRYPTO`, `CASH`, `DEBT`, `PENSION`), stored in `stead_accounts.type`, and every rule keys off it. Built-in labels are localized.

You can change an account's type from its menu. Its balances, checks and movements stay as they are. The investment guard (`investment_account`) and the mortgage guard (`mortgage_account`) check the resulting base type.

`SAVINGS` (deposit or interest-bearing account) behaves like a bank account: movements, balance checks and transfers all work, and it counts as liquidity in net worth. Interest is not tracked separately: record it as an income movement.

`PENSION` accounts are valued from dated balance checks, like any other account. They count once in net worth as an asset. Investments shows them in their own section, with their balance and last check date. They can't take investment transactions, so they never enter holdings, portfolio value, performance, allocation or tax estimates.

Migrations:
- `20261128090000_pension_account_type` only adds the enum value. It has to stay in its own migration.
- `20261208110000_savings_account_type` only adds the enum value, in its own migration for the same reason.
- `20261128090100_custom_account_types` added the custom-type table. `20261208100000_drop_custom_account_types` removes it again and drops `stead_accounts.custom_type_id`; accounts keep their built-in `type`, only the custom label is lost.

Apply them only to a local database unless separately approved. Then rerun `db/grant-runtime.sql`.

## Cash flow and budget (M1)

Pages live under `/en` and `/it`: overview, `cash-flow` (Income and Expenses columns, new movement, separate Transfers group), `budget`, `recurring` and `accounts` (accounts, categories, rules). Each register group has its own 50-row server-filtered page (`pageIn`, `pageOut`, `pageTransfers`); month and filter changes reset all pages. Column totals remain the full month's totals, independent of account/category filters, and voided rows remain visible but do not count. Refunds reduce Expenses. The JSON API is under `/api/cash-flow/` (accounts, categories, movements, transfers, rules, budget, recurring, summary); every call needs the signed-in session, mutations need a same-origin `Origin` header, and responses are never cached. The movements endpoint accepts optional `direction=in|out|transfers` alongside its existing filters and `page`. Amounts are integer euro cents, movement dates are calendar dates, and "today" and calendar months follow Europe/Rome. Movement and recurring descriptions are stored as AES-256-GCM ciphertext, with a key derived from `AUTH_ENCRYPTION_KEY`: keep that key stable, because rotating it makes stored descriptions unreadable.

## Investments (M3)

Open `/en/investments` or `/it/investments` to manage instruments, buys, sells, dividends, coupons and dated manual prices. Holdings show exact fractional quantities, weighted average cost, market value, unrealised gain and allocation by instrument kind, alongside a 12-month market-value history. All amounts are EUR: enter the actual EUR amount paid or received for foreign-currency instruments. getstead tracks investments; it never recommends trades.

Quantities are decimal strings with up to 10 decimal places (`Decimal(28,10)`); unit prices are positive EUR-per-unit decimal strings with up to 8 (`Decimal(18,8)`). Calculations use a separate 60-digit decimal context with half-up rounding. Transaction amounts, fees and withholding use integer cents, each at most 100,000,000,000 cents; dividends and coupons have no fees and buys have no withholding. A buy adds gross amount plus fees to cost basis. A sell removes the rounded proportional weighted-average basis; realised gain is gross proceeds minus fees minus removed basis, before withholding. Trade amount is the actual gross amount, independently entered from the manual valuation price. A dated valuation uses the latest quote on or before that date; without a quote it falls back to remaining cost and is marked **no price**. Manual quotes replace the price for the same instrument and date and can be removed.

Execution order is `(tradeDate, ordinal, id)` per instrument across accounts. New rows receive the next ordinal on that date, including voided rows in its allocation; edit the ordinal to change same-day execution order. Changes, voids, restores and instrument reassignments replay both affected histories and reject any negative position or historical holding value over 1,000,000,000,000 cents. Instruments and accounts can be archived; historical holdings remain included. Unarchive or reassign to active parents before editing/restoring an archived association. Investment transaction history is voided, never deleted. Each user can have at most 1,000 instruments (archived included) and 10,000 transactions (voided included).

For **brokerage and crypto accounts**, a balance check means **cash only at the end of its day**. Investment transactions strictly after the latest check date through the valuation date derive cash effects: BUY −(gross + fees), SELL +(gross − fees − withholding), DIVIDEND/COUPON +(gross − withholding). Check-day transactions are already included in that check. Net worth adds holdings to those cash balances: a €600 buy after a €1,000 cash check gives €400 cash + €600 holdings = €1,000. Voiding removes the cash effect and position effect. Deposits into the broker remain normal transfer movements. **Do not also enter a cash-flow movement for the same investment transaction.** No linked movements are created; investment trades, dividends and coupons are excluded from the cash-flow register, budgets and monthly cash-flow income/expense in v1. Income is shown separately on Investments.

Tax cards are an **indicative estimate, not a tax statement**. Realised gains and losses net within each calendar year and tax class; positive net gains are estimated at 26%, or 12.5% only for `IT_GOV_BOND` (Italian government bonds). Foreign government bonds use `BOND` at 26%. Losses are displayed, never carried forward. Changing an instrument's current kind recalculates all historical estimates. Withholding is recorded separately from this estimate.

All investment APIs use the existing authenticated, same-origin, no-store wrapper: `GET/POST /api/investments/instruments`, `PATCH /api/investments/instruments/:id`, `GET/POST /api/investments/transactions`, `PATCH /api/investments/transactions/:id` (including `{ "voided": true/false }`), `GET/POST /api/investments/quotes`, `DELETE /api/investments/quotes/:id`, and `GET /api/investments/portfolio`. Decimal JSON inputs must be strings, cents must be safe integer numbers. Invalid values return 422 (`value_out_of_range` for decimal/range limits, `negative_position` for overselling). Incompatible account type changes return 409 `investment_account`, even when their transaction history is voided. Unknown fields are rejected.

M3 writes take a per-user transaction advisory lock to serialize quota checks, then lock account rows in ID order, then affected instrument rows in ID order; account-type edits take the same account lock. Net worth and portfolio reads use RepeatableRead snapshots. Exact accumulation uses bigint or the isolated Decimal context; the checked `toSafeCents()` converter rejects overflow before numeric display. Because gross amounts and fees each have their own cap, accumulated cash/cost magnitudes can reach 2e15 cents, rather than the plan's 1e15 estimate; holdings are bounded by 1e15 and all numeric boundaries remain checked.

The migration `20261123090000_investments` follows profile. Apply only to a local database unless separately approved, then rerun `db/grant-runtime.sql`. Corporate actions, tax lots and loss carry-forward remain out of scope.

Daily closing quotes use Yahoo Finance through [yfinance](https://github.com/ranaroussi/yfinance). The quotes schema and runtime grants from `20261129090000_market_quotes` still apply. For local development, install `requirements.txt` in Python 3.12 and optionally set `MARKET_DATA_PYTHON` to that interpreter. The app uses `py -3` on Windows and `python3` elsewhere by default. On Vercel, set `MARKET_DATA_BRIDGE_SECRET` to a random server-only value to enable calls to the Python function. For a protected deployment, set `MARKET_DATA_BRIDGE_ORIGIN` to an accessible HTTPS origin serving the same function and sharing the same secret.

In Investments, link a stock, ETF or fund by confirming its ticker, market and currency. Opening Investments refreshes eligible open positions on demand. The app shares a 12-hour cache and limits uncached market-data lookups to 25 per rolling 24 hours. Saved closes contribute to Investments and Net Worth, and a manual price takes precedence for the same date. Existing listings using supported exchange suffixes are translated when read, and their saved closes remain available.

Additional synthetic local proof (URLs must point to the dedicated local test database):

```sh
node --env-file=.tmp/stead-m1-test.env --test --test-concurrency=1 server/cash-flow/postgres.integration.ts server/investments/postgres.integration.ts
node --env-file=.tmp/stead-m1-test.env node_modules/prisma/build/index.js migrate diff --from-config-datasource --to-schema db/schema.prisma --exit-code
node --env-file=.tmp/stead-m1-test.env --test server/investments/migration.integration.ts
```

The fresh-chain test creates and drops only its uniquely named, empty `stead_m3_chain_*` local database and requires `CREATEDB`; it fails explicitly if the test owner lacks that privilege. The regular investment integration suite uses the runtime role for services and the owner only to provision synthetic fixtures.

## Property and condominium (M4a)

Open `/en/property` or `/it/property` to track properties and their condominium. A property has an estimated value over time (one valuation per date; the latest on or before today counts, with none it counts as zero and is flagged), your ownership share (basis points, for example 50% for half) and an optional informational link to a `DEBT` account as its mortgage. The loan already counts as a liability in net worth, so linking it changes no total; the card only shows equity (your value share minus the mortgage balance). A property sold on a date stops counting from that date. All values are your own estimates, not appraisals.

Condominium: millesimi tables (for example General, Lift) hold your thousandths out of the building total and show your voting weight. Instalments are recurring expenses linked to the property. Include any balancing payments and extraordinary works in the instalment amount, then confirm each payment in Recurring to book its movement.

### Property costs (M4b)

The property page and `GET /api/property/costs?year=YYYY[&propertyId=…]` show instalment costs per property and in total, for one calendar year (default: the current year in Europe/Rome):

- **Paid**: the movement amounts of confirmed or matched instalments, by booking date. Reopening an instalment unlinks the movement and returns the instalment to the unpaid totals.
- **Overdue** and **still to come**: instalments of active schedules that Recurring has not resolved, at the schedule amount. Due before today they are overdue (never dropped from the total); from today to 31 December they are still to come. A past year has nothing to come, a future year is all to come.
- **Expected total** = paid + overdue + still to come. An estimate, not an accounting statement. Millesimi and ownership share are not applied: amounts are what you pay.

Recurring expenses can be deleted from the active or archived list. A template with payments is hidden while its links remain available to the register and property cost history. A template without payments is deleted together with any skipped dates and property schedule link.

Unlinking an instalment schedule (`DELETE /api/property/schedules/:id`) is refused with 409 `schedule_has_payments` once it has a payment, because the link is what attributes paid costs to the property; archive the recurring expense instead. The check runs under the recurring template row lock, the same lock confirm and match take. Rental or other income is not modelled: record it as a normal income movement and name the property in the description. Bills, subscriptions, a rental-income engine, attachments and reminders are not planned for now (see `docs/plans/2026-11-21-m4b-property-costs.md`).

APIs (same authenticated, same-origin, no-store wrapper): `GET /api/property`, `GET /api/property/costs`, `POST /api/property/properties`, `PATCH /api/property/properties/:id`, `POST /api/property/valuations`, `PATCH|DELETE /api/property/valuations/:id`, `POST /api/property/tables`, `PATCH|DELETE /api/property/tables/:id`, `POST /api/property/schedules`, `DELETE /api/property/schedules/:id`. The retired charge endpoints return 410 for authorized requests.

Property writes take a per-user advisory lock (key 4) before account and property locks. The archive migration removes the link that prevented deletion of a millesimal table referenced by a historical charge. It preserves historical rows and movements, and backup JSON v1 still exports and restores them. Apply migrations locally unless separately approved, then rerun db/grant-runtime.sql. Runtime access to the historical table is limited to backup and restore reads and inserts.

### Condominium cost history

The property detail shows all completed statements independently of the year selector. Statements record the owner's share and have no effect on recurring payments, account movements or budgets. The final cost is the statement total plus a signed adjustment (debit positive, credit negative). Monthly averages use the inclusive month count. Comparisons require consecutive periods of equal length and percentages require a non-zero base.

`GET /api/property/statements?propertyId=…` returns the statement history and property categories. POST to the collection with `propertyId`, `periodStart` and `periodEnd` (first and last calendar days of whole months), `totalCents`, `adjustmentCents` and `items`. An empty list means simple entry. Otherwise up to 200 items have unique `categoryId` values and positive `amountCents`, summing to the pre-adjustment total. Send compact JSON within 16 KiB. Periods cannot overlap within a property.

GET, POST and PATCH return an opaque `version` per statement. PATCH the statement ID with the complete replacement excluding `propertyId` and including the original `version`. DELETE requires a JSON body containing only `version`. On 409 `statement_changed`, reload the history and review the current statement before retrying.

`GET /api/property/condo-categories?propertyId=…` lists categories including archived ones. POST with `propertyId` and `name`, or PATCH the category ID with `name` or `archived`. Archived categories remain on existing statements. Backup v7 requires the arrays `condoStatements`, `condoStatementItems` and `condoCategories`, even when empty. Versions 1–6 can omit them. Restore enforces the same 200-item limit per statement.

## License

Proprietary and confidential. See [LICENSE](LICENSE) for the full notice.
