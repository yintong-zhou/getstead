## Piano: fix movimenti, Budget, Reports + suggerimento categoria e ultimo conto

Cosa ho trovato nel codice e che cambia il perimetro:
- **Un suggerimento categoria esiste già**, ma lavora solo sulle regole. `POST /rules/suggest` (`server/cash-flow/rules.ts:61`) confronta la descrizione con le frasi salvate tramite "ricorda frase", e il form lo chiama con 300 ms di debounce (`components/cash-flow/movements-view.tsx:114-125`). Senza regole salvate non propone nulla. Quindi non serve un sistema nuovo: aggiungo il fallback sullo storico dei movimenti.
- **Il server applica la stessa logica al salvataggio.** Se l'utente non tocca la categoria, il client non la invia (`movements-view.tsx:210-212`) e il server la ricava con `suggestCategory` (`server/cash-flow/movements.ts:185`). Lo storico va quindi aggiunto anche lì. Altrimenti la UI mostra una categoria e il movimento viene salvato senza.
- **Il selettore categoria è il componente condiviso `components/select.tsx`.** Con 7 o più opzioni diventa un `<input>` di ricerca, quindi apre la tastiera. Il bug va corretto lì, e il fix vale per tutti i selettori dell'app.
- Le descrizioni sono cifrate (`description_enc`, AES-256-GCM). Il confronto avviene in memoria dopo la decifratura, mai in SQL.

## Phase 1: Selettore categoria che non si apre al secondo tocco su mobile (@frontend_dev)
**Obiettivo:** con la tastiera già aperta (per esempio dopo aver scritto la descrizione), un tocco sul campo categoria apre subito la lista, come al primo tocco.

- Riprodurre su un viewport mobile con tastiera aperta (iOS Safari, se possibile). Ipotesi da verificare in `components/select.tsx`, nell'ordine:
  1. `place()` (righe 54-73) calcola la posizione prima che il browser porti il campo in vista sopra la tastiera. Con `visualViewport` ridotto, `below` e `above` possono valere circa 0, quindi `maxHeight` va a 0 e la lista esiste ma non si vede.
  2. Una corsa tra `onFocus` → `select()` e `onClick` → `show()` (riga 198) quando il campo prende il focus mentre la tastiera è già aperta.
- Correggere la causa, non il sintomo. Per esempio: un'altezza minima utilizzabile per la lista, riposizionare dopo il resize/scroll del `visualViewport`, e ripiegare sul lato con più spazio. Il comportamento desktop e da tastiera (frecce, Esc, Tab, ricerca) non deve cambiare.
- Estrarre il calcolo della posizione in una funzione pura e aggiungere uno unit test con un viewport "tastiera aperta" sintetico.

**Verifiche:**
- La lista si apre al primo e al secondo tocco, con la tastiera aperta e con la tastiera chiusa.
- La lista resta visibile sopra la tastiera.
- Il nuovo test passa.
- `npm run lint`, `typecheck`, `test` e `build` passano.

## Phase 2: Toggle accrual basis in Budget e impostazione contanti in Reports [minor] (@frontend_dev)
**Obiettivo:** su mobile il label e lo switch sono allineati e l'impostazione contanti resta dentro la card.

- Budget: `BasisToggle` (`components/cash-flow/budget-view.tsx:121-132`) riusa `.archived-filter`. Il testo va su una o più righe a sinistra, lo switch resta centrato in verticale a destra e non si restringe (`flex-shrink: 0`). Va bene anche a 320 px.
- Reports/impostazioni: in `components/profile/cash-reporting-settings.tsx` lo switch non ha un label visibile (solo `aria-label`) e sporge dalla card. Riga flex con testo (`copy.excludeCash`) e switch, `min-width: 0` sul testo, nessun overflow orizzontale. Gli stili vanno in `components/profile/profile.css`.
- Solo CSS e markup. `aria-checked` e la descrizione accessibile restano come sono.

**Verifiche:**
- A 320, 375 e 768 px e su desktop lo switch è allineato al label e nulla esce dalla card.
- Le quattro verifiche npm passano.

## Phase 3: Ricordare l'ultimo conto usato [minor] (@frontend_dev)
**Obiettivo:** il form "Nuovo movimento" riparte dall'ultimo conto con cui l'utente ha salvato un movimento.

- `localStorage`, con una chiave per utente (per esempio `getstead:last-account:<userId>`). Il valore è solo l'ID del conto: niente nomi, importi o altri dati. Se il form non riceve già lo userId, passarlo dalla pagina server.
- Salvare dopo un invio riuscito (`submit`, `movements-view.tsx:216`). Per i giroconti salvare il conto di origine.
- Leggere in un `useEffect` dopo il mount, non nell'inizializzatore di `useState`, per evitare un mismatch di idratazione. Applicare il valore solo se l'ID è tra i conti attivi (`active`). Altrimenti tenere il default attuale (`active[0]`).
- Un `localStorage` non disponibile (modalità privata, eccezione) non deve rompere il form.

**Verifiche:**
- Dopo aver salvato con il conto B e ricaricato, il form propone B.
- Con B archiviato, il form propone il primo conto attivo.
- Le quattro verifiche npm passano.

## Phase 4: Suggerimento categoria dallo storico (@backend_dev)
**Obiettivo:** se nessuna regola corrisponde, l'app propone la categoria che l'utente usa di solito per descrizioni simili. L'utente può sempre cambiarla.

- Funzione pura in `server/cash-flow/calc.ts`, per esempio `suggestFromHistory(description, kind, history)`:
  - normalizza come `normalizePhrase`;
  - prima cerca una corrispondenza esatta della descrizione normalizzata e sceglie la categoria più frequente; a parità vince la più recente;
  - altrimenti calcola la sovrapposizione di token significativi (tralasciando numeri e token più corti di 3 caratteri), con una soglia minima;
  - sotto la soglia restituisce `null`;
  - filtra per tipo: EXPENSE e REFUND → categorie spesa, INCOME → categorie entrata.
- `server/cash-flow/rules.ts`:
  - `suggestCategory` resta l'unico punto d'ingresso: prima le regole, poi lo storico.
  - Lo storico è limitato agli ultimi ~300 movimenti dell'utente: query con `where: { userId }`, non annullati, con categoria non archiviata, decifrati con `text-crypto.ts`.
  - Le descrizioni decifrate non vanno mai nei log.
- `POST /rules/suggest` accetta un campo opzionale `kind` (validato con `Reader`). La risposta resta `{ categoryId, rule }`; `rule` vale `null` quando il suggerimento arriva dallo storico.
- `server/cash-flow/movements.ts:185` usa lo stesso percorso con il segno dell'importo, quindi il valore salvato coincide con quello mostrato. Vale anche per le automation token.
- Client (`movements-view.tsx:118`): passare `kind` nella chiamata e aggiungerlo alle dipendenze dell'effetto. Il resto della UI c'è già (hint `suggestedCategory`, scelta manuale prioritaria).
- Test:
  - unit test in `calc.test.ts` con dati sintetici: match esatto, token, tipo opposto escluso, nessun match, categoria archiviata esclusa;
  - un caso in `postgres.integration.ts` che dimostra che lo storico dell'utente A non suggerisce nulla all'utente B.

**Verifiche:**
- Con lo storico "Esselunga" → Spesa, scrivere "esselunga via roma" propone Spesa. Una regola salvata ha la precedenza sullo storico.
- Un'entrata non riceve mai una categoria di spesa.
- Le query sono filtrate per userId.
- Le quattro verifiche npm passano; i test d'integrazione passano se il DB locale è disponibile, altrimenti va detto esplicitamente.

**Revisione sicurezza (@security):** filtro per userId sulla nuova query, nessuna descrizione decifrata nei log, `kind` validato.