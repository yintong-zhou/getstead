---
type: handoff
date: 2026-12-07
status: pronto per review
seq: 2
prev: docs/handoff/2026-12-07-api-management.md
tags: [api, automation, sidebar, pagination, motion]
---

## Obiettivo

API management page with a fuller working area on desktop. Long lists don't stretch sections: they get a short preview, or a dedicated page with pagination and filters. This applies app-wide, with the API section first.

## A che punto siamo

Everything is done and verified. Nothing is committed on `feat/api-management`.

- **Compact sidebar (desktop ≥1280px):**
  - shows icons only;
  - the toggle sits above the profile;
  - Motion `layout` animates the panel, items and page, and the labels fade;
  - the choice is kept in `localStorage` `getstead.sidebar` and read before paint, so there is no flash.
- **Request log:**
  - the full log is now its own page, `/profile/settings/api/requests`, with 20 rows per page, a total count, free-text search (token, code, status such as 429), filters and CSV export;
  - the API page shows only the latest 5 requests, with a "View all" link;
  - outcome legend rows link to the log filtered by that outcome.
- **Capped lists:** `components/capped-list.tsx` (`useCappedList`) caps lists at 6 with a "Show all (N)" toggle. It is used for:
  - API tokens (cap 4);
  - property utility bills;
  - property valuations;
  - recurring payments: due occurrences and active templates (cap 8).
- **Verification:**
  - lint is clean;
  - typecheck passes;
  - 216 unit tests and 131 Postgres integration tests pass;
  - the build passes;
  - Playwright: collapse 232→76px, the compact state survives reload, the log shows 20 rows over 5 pages, searching "429" returns 3 rows, and at 390px there is no horizontal scroll.

## Cosa abbiamo provato che NON ha funzionato

- **Search beside the selects** (`span 2`): the hint wrapped, and "To" and "Apply" fell onto a second row. The search now takes its own full row.
- **`node -e "..."` from bash containing `${count}`:** bash expands it to an empty string. Escape it as `\${count}`, or use the Edit tool.

## Problemi incontrati e come li abbiamo risolti

- **404s in Playwright after a rebuild:** the old `next start` was still running. Kill the PID on port 3100 and restart.
- **The Motion layout animation didn't run:** the attribute change has to happen in React's commit (`data-sidebar` on `.workspace`), not only on `<html>`.

## Decisioni prese

- **App-wide audit:**
  - Already paginated: admin logs and users, movements, investment transactions.
  - Bills are already scoped by year, and valuations are few per year, so a cap plus "show all" is enough for both.
  - Recurring payments: due occurrences and active templates are capped at 8.
  - Left as they are, because they are bounded by nature: accounts, holdings, contracts, condo tables and schedules.
  - Rejected: a paginated page for each of these lists, which would be over-built. A cap with a toggle can still grow back to full length when opened; if the user wants the strict version, give these lists pages too.
- **Request log page size:** 20 rows. Rejected: 50, because the page would be too long.

## File toccati

- `components/workspace.tsx` (new): Motion frame with the sidebar.
- `components/app-shell.tsx`: renders the frame through `Workspace`.
- `components/profile/appearance.ts`: sidebar bootstrap, read/save and subscribe.
- `app/[locale]/layout.tsx`: bootstrap script in `<head>`.
- `app/globals.css`: compact rules and `.capped-toggle`.
- `components/capped-list.tsx` (new); `components/dashboard-copy.ts`: `showAll`, `showFewer`, `collapse`/`expandSidebar`.
- `components/property/bills.tsx`, `components/property/forms.tsx`, `components/cash-flow/recurring-view.tsx`: capped lists.
- **API, server:**
  - `server/automation/query.ts`: `q`, `apiHref` points to `/requests`.
  - `server/automation/requests.ts`: `searchWhere`, `RequestPage`, `recentRequests`.
- **API, pages and components:**
  - `app/[locale]/profile/settings/api/requests/page.tsx` (new);
  - `api-requests.tsx`: `ApiRecent` added;
  - `api-dashboard.tsx`, `api-overview.tsx`, `api-tokens.tsx`, `api-copy.ts`, `api.css`.
- **Tests:** `server/automation/requests.test.ts`, `server/automation/postgres.integration.ts`.

## Dove vogliamo andare

1. Get the user's OK, then commit `feat/api-management` and open the PR.
2. Before merging, and only with explicit OK: run the production migration `20261212090000_automation_api`.
3. Test the Shortcut on a real iPhone.

## Da sapere prima di toccare qualcosa

- `prisma.config.ts` loads the production env. Export `.tmp/stead-auth-test.env` before any prisma command or test.
- `.tmp/api-seed.ts` creates a new synthetic user on every run. Run it as `node .tmp/api-seed.ts > .tmp/seed.json`.
- The Playwright scripts are in the session scratchpad: `sidebar.mjs`, `flow.mjs`, `top.mjs`.
- The compact sidebar exists only from 1280px up. Below that the mobile nav is unchanged.
