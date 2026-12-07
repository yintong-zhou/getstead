---
type: handoff
date: 2026-12-07
status: pronto per review
seq: 1
prev: nessuno
tags: [api, automation-tokens, shortcuts, dashboard, settings]
---

# Handoff: gestione API (interruttore, dashboard, registro richieste)

Continua il lavoro di `docs/handoff/2026-12-07-automation-tokens.md`, che ha uno slug diverso.

## Obiettivo

Il proprietario vuole che le API dei token di automazione (Comandi Rapidi, script) siano spente di default e si accendano da Impostazioni > "Comandi Rapidi e automazioni". Accese, aprono una pagina di gestione completa:

- una dashboard delle richieste;
- la gestione dei token;
- un registro filtrabile, con annullamento dei movimenti ed export CSV.

Il motivo è avere controllo e visibilità su un accesso esterno ai propri dati finanziari.

## A che punto siamo

- **Fatto e verificato, tutto sul branch `feat/api-management` creato da `main` (5fc454d):**
  - lint, typecheck, `npm run test` (216), `npm run test:postgres` (130/130, tutti verdi), build;
  - richieste reali con curl: 201, doppione, 422, 429 dopo 10, 403 `api_disabled` con le API spente;
  - flussi con Playwright: Annulla, filtro più CSV, pausa del token, spegnimento con redirect a Impostazioni, guida che reindirizza se le API sono spente;
  - screenshot a 390 e 1280, chiaro e scuro, senza scroll orizzontale.
- **Non fatto:**
  - **nessun commit e nessun push**: l'utente non l'ha ancora chiesto;
  - migrazione **non** applicata in produzione;
  - passata `unslop` non eseguita (era nel piano);
  - il backfill della migrazione è verificato solo a mano sul DB di test (44 utenti aggiornati), senza un test automatico.
- **Ancora mai provato:** il Comando Rapido su un iPhone vero.

## Cosa abbiamo provato che NON ha funzionato

- **Skill `impeccable`:** non è installata. L'utente ha scelto di usare quelle presenti: `frontend-design`, `motion` e i grafici Bklit vendorizzati.
- **Copiare `playwright-core` dalla scratchpad di un'altra sessione (subsmate):** il pacchetto era rotto, senza `package.json`. Va installato con `npm install playwright-core@1.49.1` dentro la scratchpad della sessione corrente.
- **`.tmp/stead-auth-test.env` della repo principale:** era un vecchio file Oracle. Quello giusto stava nella worktree ark `C:/Users/zhouy/AppData/Roaming/ark/worktrees/0e77a5d4/.tmp/`. Ora è copiato in `.tmp/`; il vecchio file è stato rinominato `.tmp/stead-auth-test.oracle-old.env`.
- **Modifiche ai file con script `node` e `replace` semplice:** falliscono sui file CRLF. Usa `.tmp/edit.cjs`, che gestisce i CRLF, oppure Edit.
- **`python`:** non è nel PATH, si apre l'alias dello Store.
- **Leggere lo stato della pagina subito dopo un'azione nei test Playwright:** `router.refresh()` arriva dopo. Aspetta l'elemento atteso, per esempio `.api-movement[data-voided]` o il badge "Paused", invece di `networkidle`.

## Problemi incontrati e come li abbiamo risolti

- **6 test di integrazione falliti con `permission denied for table stead_users` alla creazione degli utenti.**
  - Causa: Prisma manda nell'INSERT il default `false` di `api_enabled`, e `stead_auth_app` ha solo grant INSERT per colonna.
  - Correzione: `GRANT INSERT (api_enabled)` nella migrazione e in `db/grant-runtime.sql`.
  - È la seconda volta che succede, dopo `exclude_cash`: ogni nuova colonna di `stead_users` con default ha bisogno del grant INSERT.
- **`server/admin/postgres.integration.ts` confrontava `authenticateToken(...)` con uno userId.**
  - Causa: ora la funzione restituisce `{ userId, tokenId, label, refusal }`.
  - Correzione: il test confronta `?.userId`.
- **Il grafico nel riquadro in alto era troppo basso su mobile.**
  - Causa: `aspectRatio` fisso a 4/1.
  - Correzione: `aspectRatio="auto"` con `className="api-bars"` e altezza da CSS, 140px su mobile e 200px dai 720px in su.
- **La tabella del registro su mobile si leggeva solo scorrendo di lato.**
  - Correzione: sotto i 720px ogni riga diventa una scheda, solo con CSS (`grid-template-areas` in `api.css`).

## Decisioni prese

- **API spente:** i token vengono bloccati, non cancellati (403 `api_disabled`). La migrazione mette `api_enabled = true` a chi ha già token.
  - Scartati: "spegnere tutti, anche l'owner" e "spegnere revoca i token". Decisione dell'utente.
- **Tutte e quattro le azioni di gestione richieste dall'utente:**
  - annulla movimento, riusando `PATCH /api/cash-flow/movements/:id {voided:true}`;
  - pausa e riattivazione del token (colonna `suspended_at`);
  - token spostati nella pagina API;
  - export CSV.
- **Registro `stead_automation_requests`:**
  - **senza FK** su `token_id` e `movement_id`: il cambio password o 2FA e la disattivazione dell'account cancellano i token con `deleteMany`, e una FK RESTRICT li bloccherebbe;
  - copia dell'etichetta del token nella riga, così lo storico di un token revocato resta leggibile;
  - niente importi, descrizioni o IP: si leggono dai movimenti in lettura, filtrando per utente;
  - le richieste anonime con token sconosciuto vanno solo nell'EventLog admin, come prima;
  - il 429 viene registrato una sola volta per token ogni 15 minuti.
- **Quota:** si legge da `stead_auth_limits` (`attemptsUsed` in `server/auth/limits.ts`), non si stima dai log, perché la finestra parte dal primo tentativo.
- **Rotte di gestione sotto `app/api/cash-flow/`:** `access-policy.test.ts` ammette solo `catalog` e `movements` sotto `app/api/automation/`.
- **Stato dei filtri nell'URL**, puro in `server/automation/query.ts`, sul modello di `admin-query.ts`. È condiviso da server, client e test.
- **Animazioni solo in risposta alle azioni:** pannello del token creato, layout della lista, barre della quota, numeri con NumberFlow.
  - Scartata l'entrata a cascata delle sezioni, che la guida `frontend-design` considera generica.
- **Scrittura del log con `await` dentro il wrapper, non con `after()`:** è testabile direttamente con `node --test`.

## File toccati

- `db/migrations/20261212090000_automation_api/migration.sql` (nuovo): crea `api_enabled` con il backfill, `suspended_at` e la tabella delle richieste, più i grant.
- `db/schema.prisma`: `User.apiEnabled`, `AutomationToken.suspendedAt`, modello `AutomationRequest`.
- `db/grant-runtime.sql`: `api_enabled` aggiunto a INSERT e UPDATE, `suspended_at`, SELECT/INSERT/DELETE sulle richieste.
- `server/auth/limits.ts`: `limitOf()`, `attemptsUsed()`.
- `server/automation/tokens.ts`:
  - `authenticateToken` restituisce `TokenAuth` con `refusal`;
  - nuove funzioni `tokenRefusal`, `apiEnabled`, `requireApi`, `apiSummary`, `setApiEnabled`, `setTokenSuspended`;
  - `createToken` rifiuta con le API spente;
  - `listTokens` restituisce anche `suspendedAt` e `quota`.
- `server/automation/http.ts`: ordine dei controlli = token sconosciuto 401, poi limite 429, poi rifiuto 403/401, poi handler. Aggiunti `note()` e `recordRequest`.
- `server/automation/requests.ts` (nuovo): `recordRequest`, prune, `listRequests`, `requestStats`, `requestsCsv`, `romeDayStart`, `fillDays`, `csvCell`, `centsText`.
- `server/automation/query.ts` (nuovo): `parseApiQuery`, `apiParams`, `apiHref`, `apiExportHref`, `outcomeOf`.
- `server/automation/requests.test.ts` (nuovo) e `server/automation/postgres.integration.ts`: 5 test di integrazione nuovi e helper `actingUser`. Aggiornato anche `server/admin/postgres.integration.ts`.
- `app/api/automation/movements/route.ts`: chiama `note({ movementId, code })`.
- `app/api/cash-flow/automation-api/route.ts` (PATCH), `automation-tokens/[id]/route.ts` (PATCH per la pausa), `automation-requests/export/route.ts` (GET del CSV).
- `app/[locale]/profile/settings/api/page.tsx` (nuovo), `settings/page.tsx` (`apiSummary`), `settings/automation/page.tsx` (redirect se le API sono spente).
- `components/profile/`:
  - nuovi: `api-copy.ts` (EN/IT), `api-switch.tsx`, `api-dashboard.tsx`, `api-overview.tsx` (riquadro in alto e ciambella), `api-tokens.tsx`, `api-requests.tsx`, `api.css`;
  - modificati: `automation-settings.tsx` (ora solo interruttore e link), `settings-view.tsx`, `copy.ts` (errore `api_disabled`).

## Dove vogliamo andare

1. **Chiedi all'utente l'ok per commit e PR** di `feat/api-management` verso `main`. Usa le righe di attribuzione richieste.
2. **Chiedi l'ok per la migrazione in produzione e applicala PRIMA del merge.** Se il codice arriva prima della migrazione:
   - i token rispondono 500;
   - Impostazioni va in errore;
   - l'admin non riesce a creare utenti.

   Si lancia dalla repo con `DATABASE_ADMIN_URL` preso da `credentials/stead-postgres.env`. Dopo, verifica i grant di `stead_auth_app`.
3. Chiedi all'utente un riscontro su un iPhone vero, sia sul Comando Rapido sia sulla pagina API.
4. Se l'utente lo vuole, fai la passata `unslop` su `components/profile/api-*`.
5. Valuta con l'utente una directive per le migrazioni in `directives/`, che non esiste ancora, con la regola del grant INSERT per le colonne di `stead_users`. Prima di crearla chiedi.

## Da sapere prima di toccare qualcosa

- **Test di integrazione:**
  - servono Docker e il container `stead-test-pg` su 127.0.0.1:58432;
  - si lanciano con `npm run test:postgres`, che legge `.tmp/stead-auth-test.env`.
  - La migrazione nuova e il grant INSERT sono già applicati al DB di test a mano con `docker exec ... psql`.
- **`prisma.config.ts` carica `credentials/stead-postgres.env` (produzione):** prima di qualsiasi comando `prisma` esporta le variabili del file di test. Le variabili già presenti nell'ambiente vincono, verificato. `prisma migrate diff` mostra solo due differenze note e innocue: il default di `role` e il nome di una FK.
- **Server locale:**
  - `npm run build`, poi `node --env-file=.tmp/stead-auth-test.env node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100`;
  - per fermarlo, trova il PID con `netstat -ano` e chiudilo con `taskkill //PID <pid> //F`.
- **Dati sintetici:** `node --env-file=.tmp/stead-auth-test.env .tmp/api-seed.ts > .tmp/api-seed.json` crea l'utente, la sessione, due token e 30 giorni di storico. Il cookie è `getstead_session`.
- **Script Playwright:** sono nella scratchpad della sessione (`shots.mjs`, `flow.mjs`, `crop.mjs`), che può essere stata svuotata. Usano il Chrome di sistema.
- **Il 404 in console in locale** è `/_vercel/insights`: è normale.
- **Un 403 `api_disabled` nel registro** viene dalle prove con curl fatte a API spente. Non è un bug.
