# Public user guide (`/guide`)

## Context

Anyone, signed in or not, can open a guide that explains how each section works and how to set things up, and can search it by keyword. It sits next to `/privacy` as a public page.

Decisions made by the owner (2026-12-11):
- **Look: hybrid.** The public top bar from the landing page (`landing-nav`). Below it, a section index and content cards that use the app's tokens, font and glass.
- **Structure:** one page, `/[locale]/guide`, with an index. Each topic has an anchor.
- **Search:** typing filters the topics as you go and highlights the matches. It ignores case and accents. Each topic also carries hidden keywords.
- **Entry points:** landing top bar and footer, a "Guide" item in the profile menu, a "?" icon in each section's heading (it opens the matching topic), and the sitemap with EN/IT hreflang.
- **Content:** the finance sections, Profile and Settings, Getting started and an FAQ. Admin is left out.
- **Pictures:** the existing landing mocks (`components/landing/mocks.tsx`). No screenshots.
- **Copy:** Claude drafts EN and IT from the code and the real UI labels, and the owner reviews them before merge.
- **Back to the app:** the guide's top bar has an "Open the app" link to `/{locale}/overview` in place of "Sign in". A user who is signed in goes straight in, and one who isn't is sent to login.
- **"?" icon:** opens the guide in a new tab (`target="_blank" rel="noopener"`), so a half-filled form isn't lost.
- **Upkeep:** a test checks that every app section has a guide topic in both languages, and AGENTS.md gets one rule line.

Out of scope: admin pages, screenshots, one page per topic, a Ctrl+K palette, `?q=` in the URL, server-side search, any new dependency.

## Design

### Content model: `components/guide/copy.ts`
The same pattern as `privacy-copy.ts`: a typed object `guideCopy: Record<Locale, GuideCopy>`.

```ts
type Block = { p: string } | { steps: string[] } | { tip: string };
type Topic = {
  id: string;            // English slug, the same in both locales: the anchor (#cash-flow-import)
  section?: AppSection;  // links the topic to an app page for the "?" icon and the coverage test
  title: string;
  keywords: string[];    // synonyms the text doesn't contain: "IBAN", "csv", "excel", "2FA", "OTP"
  blocks: Block[];
  mock?: "overview" | "budget" | "netWorth" | "investments" | "property";
};
type Chapter = { id: string; title: string; topics: Topic[] };
```
Chapters: Getting started, Cash flow, Net worth, Property, Profile and settings, FAQ.
UI labels in the text are written exactly as the app shows them, in bold (`**Add movement**`), and the page turns them into `<strong>`. That is the only markup: no Markdown parser.

`copy.ts` and `search.ts` use relative `.ts` imports, as in `server/seo.ts`, so `node --test` can load them without `@/` aliases.

**Coverage, enforced by types:** `topicFor` in `copy.ts` is declared with `satisfies Record<Exclude<Section, "admin" | "admin-logs">, TopicId>`. Adding a section to `Section` without a guide topic makes `npm run typecheck` fail. To import `Section`, move it to a file without React (for example `components/sections.ts`).

### Search: `components/guide/search.ts` (pure functions, with tests)
- `normalize(s)` = `s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()`.
- `matches(topic, query)`: the query is split on spaces, and **every** term must appear in the title, the keywords or the text (AND).
- `highlight(text, query)`: splits the text into `{ text, hit }` pieces for `<mark>`, with indices computed on the normalized text so accents line up.
- If an accented character changes length after `normalize`, highlighting falls back to no highlight rather than marking the wrong letters.
- The `**bold**` markers are stripped before matching, and each segment is highlighted on its own, so a `<mark>` never straddles a marker.
- A topic found only through a hidden keyword shows a small hint ("found by: IBAN"), so it's clear why it appears.

### Page: `app/[locale]/guide/page.tsx`
- Static like `/privacy`: `generateMetadata` with `landingAlternates(locale, "/guide")`, the header copied from privacy (skip link, wordmark, language switch to `/{other}/guide`).
- The server renders the whole page: every topic is in the HTML for SEO and for users without JS.
- `components/guide/guide-view.tsx` (client) receives the locale's copy and holds `query`:
  - a search box (`type="search"`, label, `aria-controls`) and a result count in `aria-live="polite"`;
  - with a query: only matching topics and chapters stay visible, with `<mark>`; a "No results" message plus a "Clear search" button;
  - index: sticky on the left on desktop, a `<details>` at the top on mobile; it lists only the visible topics.
- Cards use the app's existing `card` class and glass variables; a small `components/guide/guide.css` for the two-column layout. Check that `landing.css` and `globals.css` don't clash (background, light/dark theme) on the public page.
- Mocks: the existing components, shown in the topic when `mock` is set. Motion: none beyond the existing `PageEnter` if needed (transform/opacity only).

### Entry points
1. **Landing:** a "Guide" link in `landing-nav` and in the footer (`components/landing/landing.tsx`, `copy.ts` EN/IT).
2. **Profile menu:** a "Guide" item in `profile-menu.tsx`, opening in a new tab like the "?" icon. Keep the keyboard roving focus working: the item indices shift (`languageIndex`).
3. **"?" icon:** in `AppShell`, next to `action` in `page-title-row`, a link `/${locale}/guide#${topicFor(current)}` in a new tab, with `aria-label` "Guide: <section> (opens in a new tab)". Hidden for admin. Add a `help` icon (a circle with a question mark) to `components/icon.tsx`.
4. **SEO:** add `"/guide"` to `publicPaths` in `server/seo.ts`; the sitemap picks it up. `robots.ts` already allows it.

### Topic outline (the copy is written in T4)
- **Getting started:** what getstead is; create your accounts; record or import your first movements; set a budget; daily use. Privacy and data in short.
- **Overview:** what the cards and the chart show; the amount-visibility toggle.
- **Movements:** add, edit, void; categories; transfers between accounts; refunds and spread expenses; filters and history. Verified on 2026-12-11: there is no CSV/Excel import for users (only a private script), so the guide says so in the FAQ, as the home page does.
- **Budget:** monthly budget per category, how actual spending is counted.
- **Recurring:** templates, confirm/skip/match an occurrence.
- **Accounts:** account types, groups, logos, balance check.
- **Net worth:** how the total and assets and debts are made up, balance checks.
- **Investments:** instruments, transactions, market prices and their refresh; taxes as an **indicative estimate** (26% / 12.5%).
- **Property:** properties, condominium instalments, extraordinary charges and balancing payments, bills, contracts, costs (estimate).
- **Profile:** name, email change, password change (at least 15 characters, signs out other sessions), two-step verification (TOTP); the temporary password after an admin reset.
- **Settings:** theme, glass, cash left out of reports, backup, API tokens, automation with Shortcuts (links to the in-app guide).
- **FAQ:** where my data lives (EU); can it connect to my bank (no); does it give investment advice (no); how do I get a copy of my data (Settings → **Download backup**, unencrypted JSON). Verified on 2026-12-11: no self-service account deletion exists, so the guide must not promise it.

Every app section in `Section` except `admin`, `admin-logs` maps to one topic with `section`.

## Tasks

- **T0. Next.js docs.** Read the relevant guides in `node_modules/next/dist/docs/` as AGENTS.md requires: route conventions, `generateMetadata`, `Link` with `#hash`, static rendering.
- **T1. Model and search.** `copy.ts` with the types and topic skeletons (EN/IT titles, placeholder text), `search.ts`, `search.test.ts` (accents, keyword hit, AND, highlight, accent fallback), `copy.test.ts` (EN and IT have the same chapter and topic ids in the same order; the ids are unique; every id returned by `topicFor` exists; keywords present). Section coverage is enforced by the type in `topicFor`.
- **T2. Page.** Route, `guide-view.tsx`, `guide.css`, metadata, `publicPaths`. Check light, dark, glass off, 375 px mobile, keyboard, reduced motion.
- **T3. Entry points.** Landing (nav + footer), profile menu, the "?" icon in `AppShell`, the `help` icon. Run the tests that already cover these components.
- **T4. Copy.** Draft EN and IT by reading every view's `copy.ts` so labels match. Tax figures marked as an estimate. No real data in the examples.
- **T5. Rule and verification.** One line in AGENTS.md: "Changing a user-facing feature means updating `components/guide/copy.ts` in EN and IT". Then `npm run lint`, `typecheck`, `test`, `build`. The owner reviews the copy before merge.

## Open points for the owner during review
- The "Guide" / "Guida" labels in the menu and the landing page.
- The FAQ answers about free/paid and data deletion: what to promise publicly.
