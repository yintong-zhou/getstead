---
type: handoff
date: 2026-12-07
status: in corso
seq: 1
prev: nessuno
tags: [automation-tokens, shortcuts, profile, budget]
---

# Handoff: automation tokens e Comandi Rapidi

## Obiettivo

Finire la funzione "automation tokens": aggiungere movimenti da un Comando Rapido di iPhone (o da uno script) senza aprire l'app, con un token personale `gst_…`. Il proprietario vuole la configurazione più semplice possibile: tutto copiabile, il minimo da scrivere a mano. Il prossimo miglioramento richiesto è un menu a tendina nella guida per scegliere il conto.

## A che punto siamo

- **In produzione:**
  - il codice base dei token è su `main` dalla PR #41;
  - la migrazione `20261210090000_automation_tokens` è stata applicata il 2026-12-07 con l'ok dell'utente;
  - i permessi di `stead_auth_app` sulla tabella sono verificati.
  - Prima mancava la tabella, quindi Impostazioni andava in errore, e anche cambio password, disattivazione account e cambio 2FA fallivano.
- **Solo in locale, 6 commit NON pushati** sul branch `ark/correggi-un-problema-in-codice-nella-par-0e77a5d4`. Nessuno richiede migrazioni.
  - `1267868` Budget: toggle Competenza su una riga sua (su mobile l'etichetta andava a capo lettera per lettera).
  - `87c9c13` Test di integrazione dei token su PostgreSQL (`server/automation/postgres.integration.ts`).
  - `c43f71c` Limiti per token, protezione dai doppioni, prima versione della guida.
  - `52accb2` Testi più precisi su limiti e doppioni; nelle righe del Budget i nomi lunghi non si spezzano più a metà parola.
  - `2660aa6` Guida spostata nella pagina `/[locale]/profile/settings/automation`.
  - `67efaca` Pulsante Copia su ogni valore della guida; il token appena creato offre `Bearer gst_…` pronto da incollare.
- **Funziona e l'ho verificato:**
  - lint, typecheck, `npm run test` (210 test), build;
  - 10 test di integrazione sui token;
  - screenshot a 390px e a 1280px;
  - il pulsante Copia scrive davvero negli appunti (provato con Playwright).
- **Non verificato:** i nomi delle azioni dell'app Comandi nella guida sono scritti a memoria e nessuno li ha provati su un iPhone vero.
- **Non iniziato:** il menu a tendina per scegliere il conto (vedi sotto).

## Cosa abbiamo provato che NON ha funzionato

- **Chiave per richiesta (`Idempotency-Key`) contro i doppioni:** scartata. I Comandi Rapidi non ritentano da soli e un nuovo avvio genera una chiave nuova, quindi non ferma né il doppio tocco né il rilancio dopo un timeout.
- **Guida come `<details>` a scomparsa dentro Impostazioni:** l'utente l'ha voluta in una pagina a sé, più leggibile.
- **Riavviare il vecchio container `stead-m1-pg-54432`:** non parte. Windows riserva le porte 50000–55196 su questa macchina, compresa la 54432.
- **Fermare il server con `taskkill /FI "WINDOWTITLE eq *"`:** non usarlo mai, potrebbe chiudere tutte le finestre aperte. Per fermare `next start` termina il PID in ascolto sulla porta 3100 (`netstat -ano` e poi `taskkill //PID`).

## Problemi incontrati e come li abbiamo risolti

- **Toggle Competenza schiacciato su iPhone.**
  - Causa: stava nella `card-head` flex insieme al selettore del mese, con `overflow-wrap: anywhere`.
  - Correzione: è su una riga a tutta larghezza fuori dalla `card-head`, con lo stesso stile del toggle in Impostazioni.
- **Nomi di categoria spezzati a metà parola nel Budget.**
  - Causa: l'importo in `.budget-amount` ha `flex: none`.
  - Correzione: `flex-wrap: wrap` su `.budget-item > .budget-caption`, così l'importo scende sotto il nome.
- **Liste della guida senza numeri.**
  - Causa: uno stile globale toglie `list-style`.
  - Correzione: `list-style: decimal` esplicito su `.guide-steps`.
- **Sostituzioni di testo con `node`/`sed` che non trovavano il testo.**
  - Causa: alcuni file del repo hanno fine riga CRLF.
  - Correzione: usare Edit o riscrivere il file intero.
- **Test che confrontava `Uint8Array` con `Buffer`.**
  - Causa: Prisma restituisce i campi `Bytes` come `Uint8Array`.
  - Correzione: confrontare con `Buffer.from(x).equals(...)`.

## Decisioni prese

- **Limite: per token, 10 richieste di movimento e 30 letture dell'elenco ogni 15 minuti.**
  - Usa la tabella `stead_auth_limits` già esistente, con le fasi `automove` e `autocat` in `LIMITS` (`server/auth/limits.ts`); niente migrazione.
  - Contano anche le richieste rifiutate e i doppioni.
  - Oltre il limite la risposta è 429 con `Retry-After: 900`.
  - Scartati: limite per utente (deciso dall'utente), un contatore unico per elenco e movimenti, nessun limite sulla lettura dell'elenco.
- **Doppioni: finestra di 2 minuti.**
  - Stesso conto, importo, data, descrizione (e categoria, se indicata), movimento non annullato: si restituisce quello esistente con `duplicate: true`.
  - Vale anche per i movimenti inseriti dall'app.
  - Due richieste esattamente simultanee possono passare entrambe; c'è un commento `ponytail:` in `server/automation/entry.ts`.
- **Scadenza dei token: non fatta.** Bastano la revoca manuale e quella automatica (cambio password o 2FA, account disattivato).
- **Guida con due ricette, rapida e completa, in EN e IT, su una pagina a sé.**
  - Gli admin che la aprono vengono rimandati a Impostazioni, perché non possono avere token.
- **Con il token a schermo il link alla guida apre una nuova scheda**, altrimenti il token andrebbe perso.

## File toccati

- `components/cash-flow/budget-view.tsx`, `components/cash-flow/cash-flow.css`: toggle Competenza e a capo delle righe del Budget.
- `server/auth/limits.ts`: mappa `LIMITS` e tipo `LimitPhase`.
- `server/automation/http.ts`: il wrapper `automation()` richiede `{ limit }` e controlla il limite per token con `bearerDigest`.
- `server/automation/entry.ts`: `recentDuplicate()`; `addMovement` restituisce `duplicate`.
- `app/api/automation/{catalog,movements}/route.ts`: `limit: "autocat"` e `limit: "automove"`.
- `server/automation/postgres.integration.ts` (nuovo) e `package.json` (aggiunto a `test:postgres`).
- `app/[locale]/profile/settings/automation/page.tsx` (nuovo): pagina della guida; carica gli id dei conti con `automationCatalog`.
- `components/profile/automation-guide.tsx` (nuovo): passaggi strutturati, campi JSON, elenco dei conti, riferimento per gli script.
- `components/profile/copy-value.tsx` (nuovo): componente client con etichetta, valore e pulsante Copia da 44px.
- `components/profile/automation-settings.tsx`: valori copiabili del token (`Bearer …` e solo il token), link alla guida.
- `components/profile/copy.ts`: testi EN e IT della guida (`quickSteps`, `fullSteps`, `fields` e gli altri).
- `components/profile/profile.css`: stili `.copy-value`, `.guide-*`, `.automation-guide`.
- `app/[locale]/profile/settings/page.tsx`, `components/profile/settings-view.tsx`: tolti `origin` e `accounts`, non più necessari in Impostazioni.

## Dove vogliamo andare

1. **Aggiungi alla guida un menu a tendina per scegliere il conto.**
   - Al passaggio 5 della ricetta rapida, sostituisci l'elenco di tutti i conti con un `<select>` (nome del conto) e mostra sotto l'id del conto scelto con il pulsante Copia (`CopyValue`).
   - Serve un piccolo componente client in `components/profile/`. I dati ci sono già: `accounts` (nome → id) arriva da `automationCatalog` nella pagina.
   - Con un solo conto, preselezionalo. Con zero conti, resta il messaggio `noAccounts`.
   - Verifica a 390px con Playwright.
2. Valuta lo stesso menu per la categoria nella ricetta completa, come aiuto per chi vuole fissare una categoria. Chiedi all'utente se serve.
3. Chiedi all'utente l'ok per push e PR verso `main`: i commit locali sono sei, più quelli nuovi.
4. Chiedi all'utente un riscontro su iPhone sui nomi delle azioni dell'app Comandi. Valuta anche il pulsante "Aggiungi il Comando" con un link iCloud, se l'utente costruisce e condivide il Comando una volta.
5. L'utente aveva altri screenshot di bug da mandare: chiediglieli.

## Da sapere prima di toccare qualcosa

- **Test di integrazione:**
  - servono Docker Desktop acceso e il container `stead-test-pg` sulla porta **58432**;
  - le variabili sono in `.tmp/stead-auth-test.env`, file ignorato da git;
  - si lanciano con `npm run test:postgres`.
  - Falliscono già 3 test che non c'entrano: sessione che si allunga, limite password sbagliata nel profilo, elenco conti pensione. Non sono regressioni.
- **Screenshot:**
  - `playwright-core` è installato solo nella scratchpad della sessione, non nel progetto: non aggiungerlo come dipendenza senza chiedere;
  - usa il Chrome di sistema (`C:/Program Files/Google/Chrome/Application/chrome.exe`);
  - per entrare, crea un utente sintetico con una sessione e imposta il cookie `getstead_session`.
  - Avvio dell'app: `node --env-file=.tmp/stead-auth-test.env node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100`, dopo `npm run build`.
- **I 404 su `/_vercel/insights/script.js` in locale sono normali.**
- **Migrazioni in produzione:** si lanciano dalla worktree con le variabili di `D:/DEVS/getstead/credentials/stead-postgres.env` (`DATABASE_ADMIN_URL`), e sempre solo con l'ok esplicito dell'utente.
- **Pagine nuove sotto `app/[locale]/profile/`:** devono usare `readPageUser(locale, { shared: true })`, altrimenti fallisce `server/auth/access-policy.test.ts`.
- **Le route `app/api/automation/*`:** devono passare da `automation()` e non usare `api()` né i cookie. Lo stesso test lo controlla e accetta solo le route `catalog` e `movements`.
