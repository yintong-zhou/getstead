import type { Locale } from "@/server/locale";
import type { Section } from "../app-shell";

/*
 * The public user guide (/guide). Rules the words follow:
 * - Only what the app does today, with UI labels written exactly as the app shows them, in **bold**.
 * - Tax figures are indicative estimates. No promise the app can't keep (no bank sync, no CSV import, no self-service deletion).
 * - Topic ids are English slugs, the same in both languages: they are the page anchors.
 * Changing a user-facing feature means updating this file in EN and IT (see AGENTS.md).
 */

/** A paragraph, numbered steps or a highlighted tip. `**text**` marks a UI label. */
export type Block = { p: string } | { steps: string[] } | { tip: string };
export type MockName = "overview" | "budget" | "netWorth" | "investments" | "property";
export type Topic = { id: string; title: string; keywords: string[]; blocks: Block[]; mock?: MockName };
export type Chapter = { id: string; title: string; topics: Topic[] };

/** The topic each signed-in section's "?" icon opens. A new Section without an entry fails typecheck. */
export const topicFor = {
  overview: "overview",
  "cash-flow": "movements",
  budget: "budget",
  recurring: "recurring",
  accounts: "accounts",
  "net-worth": "net-worth",
  investments: "investments",
  property: "property",
  profile: "profile",
} as const satisfies Record<Exclude<Section, "admin" | "admin-logs">, string>;

/** Deeper pages share their section, so the shell picks their topic by route path first. */
export const topicForPath: Record<string, string> = {
  "/cash-flow/history": "movement-history",
  "/profile/settings": "settings",
  "/profile/settings/api": "automation",
  "/profile/settings/automation": "automation",
};

export type GuideCopy = {
  metaTitle: string; metaDescription: string; title: string; lead: string;
  searchLabel: string; searchPlaceholder: string; clear: string; contents: string;
  results: (count: number) => string; noResults: string; foundBy: string; example: string;
  openApp: string; helpFor: (section: string) => string;
  chapters: Chapter[];
};

const en: GuideCopy = {
  metaTitle: "Guide",
  metaDescription: "How to use getstead: accounts, movements, budget, recurring expenses, net worth, investments, property and settings, step by step.",
  title: "Guide",
  lead: "How each section works and how to set it up. Search for a word, or pick a topic from the contents.",
  searchLabel: "Search the guide",
  searchPlaceholder: "For example: transfer, budget, 2FA",
  clear: "Clear search",
  contents: "Contents",
  results: (count: number) => (count === 1 ? "1 topic found" : `${count} topics found`),
  noResults: "No topic matches this search. Try another word.",
  foundBy: "Found by",
  example: "Example with made-up numbers",
  openApp: "Open the app",
  helpFor: (section: string) => `Guide: ${section} (opens in a new tab)`,
  chapters: [
    {
      id: "getting-started",
      title: "Getting started",
      topics: [
        {
          id: "first-steps",
          title: "First steps",
          keywords: ["start", "setup", "begin", "onboarding", "new"],
          blocks: [
            { p: "getstead shows where your money stands from what you enter: no bank link is needed. A good start takes about ten minutes." },
            { steps: [
              "Open **Accounts** and add each place your money lives with **New account**: bank account, card, cash, savings, brokerage, crypto, pension fund or debt. Enter its **Current balance** so totals start right.",
              "In the same page, tap **Add starter categories** for a ready-made set. Rename or archive what you don’t need.",
              "Open **Cash flow** and record your first movements with **New movement**.",
              "Open **Budget** and give a monthly limit to the categories you want to watch.",
              "If you invest or own a home, add them in **Investments** and **Property**.",
            ] },
            { tip: "Your **Home** fills in as you go. Come back to it every few days to see the month take shape." },
          ],
        },
        {
          id: "phone",
          title: "Use it on your phone",
          keywords: ["mobile", "iPhone", "Android", "home screen", "app", "install", "tabs"],
          blocks: [
            { p: "There is no app to install: getstead is a website that works on a phone. In your browser’s share menu choose **Add to Home Screen** to open it like an app." },
            { p: "On a phone the bottom bar has four tabs: **Home**, **Flow**, **Worth** and **Property**. Under each page title, small tabs lead to the pages of that group, for example **Movements**, **Budget**, **Recurring** and **Accounts** inside Flow." },
          ],
        },
        {
          id: "data-security",
          title: "Your data and security",
          keywords: ["privacy", "encryption", "GDPR", "EU", "session", "admin", "safe"],
          blocks: [
            { p: "Movement descriptions and property addresses are encrypted before they reach the database, which sits in the EU. Every row belongs to your account: an administrator can see that your account exists, but not what is in it." },
            { p: "You stay signed in for 30 days after your last visit, and never longer than 90 days from signing in. Add **Two-step verification** in your Profile for a stronger sign-in." },
          ],
        },
      ],
    },
    {
      id: "cash-flow",
      title: "Cash flow",
      topics: [
        {
          id: "overview",
          title: "Home",
          keywords: ["overview", "dashboard", "home", "hide amounts", "privacy", "summary", "S&P 500", "VIX"],
          mock: "overview",
          blocks: [
            { p: "**Home** is the summary of everything: net worth by group, this month’s income and expenses, the trend over six months, your budgets, the latest movements and, if you invest, your portfolio against the S&P 500." },
            { p: "When a recurring expense is due, a **To review** card appears: tap **Review** to confirm it." },
            { tip: "Showing the app to someone? The eye button **Hide amounts** blurs every figure until you tap it again." },
          ],
        },
        {
          id: "movements",
          title: "Movements",
          keywords: ["transaction", "expense", "income", "spending", "add", "record", "category", "calculation", "void", "edit"],
          blocks: [
            { p: "A movement is money that enters or leaves one of your accounts. Every movement belongs to an account, so add an account first." },
            { steps: [
              "In **Cash flow** tap **New movement**.",
              "Choose **Expense**, **Income**, **Transfer** or **Refund**.",
              "Enter the amount. You can type a calculation, such as 12.50 + 5 - 2, and it adds up for you.",
              "Pick the account, the date, a description and a category. Only categories of the matching type are listed: expense categories for an expense or a refund, income categories for an income. Choose **+ New category** to create one of that type on the spot.",
              "Tap **Add movement**.",
            ] },
            { p: "**Monthly flow** shows where the month’s income went as a flow chart: from **Income** to **Expenses** and **Savings**, and from **Expenses** to your largest categories (the smaller ones are grouped as **Other**). If you spend more than you earn, a **Shortfall** appears on the left. Transfers are not counted." },
            { p: "On a phone, the chart fits the screen and its labels and amounts appear below it. Use the **Hide amounts** eye button in the chart card to hide or show the chart." },
            { p: "Use the arrows at the top to move between months. Each movement’s **More actions** menu lets you edit it, **Void** it (it stops counting but stays visible) or **Restore** it." },
            { tip: "Tick **Remember a word or phrase for this category**: next time that word appears in a description, the category is suggested for you." },
          ],
        },
        {
          id: "movement-history",
          title: "Movement history and filters",
          keywords: ["history", "filter", "search", "past", "voided", "delete", "pages", "archive"],
          blocks: [
            { p: "**View all** on a list in Cash flow opens the **Movement history**: every movement, with filters for type, period, account and category, and a choice of **Movements per page**." },
            { p: "Voided movements are listed apart. **Delete permanently** removes one for good, and **Delete … voided movements** clears them all. Deleting them can also free an account or category they were blocking." },
          ],
        },
        {
          id: "transfers",
          title: "Transfers between your accounts",
          keywords: ["transfer", "giroconto", "move money", "pair", "savings", "between accounts"],
          blocks: [
            { p: "Money you move between your own accounts is neither income nor expense, so transfers stay out of the month’s totals and budgets." },
            { steps: [
              "Tap **New movement** and choose **Transfer**.",
              "Pick the **From account** and the **To account**.",
              "Set the **Departure date**. If the money arrives later, set the **Arrival date** too; leave it empty for the same day.",
              "Tap **Add transfer**.",
            ] },
            { p: "Already recorded both sides as separate movements? Open one of them and choose **Pair as transfer**, then pick the matching movement with the opposite amount in the other account. **Unpair** separates them again." },
          ],
        },
        {
          id: "refunds-spread",
          title: "Refunds and spread expenses",
          keywords: ["refund", "reimbursement", "accrual", "spread", "prepaid", "subscription", "annual", "competenza"],
          blocks: [
            { p: "A **Refund** is money coming back for a purchase. Choose the expense category being refunded: it reduces spending in that category, in the month the money arrives." },
            { p: "Paid a whole year in advance? Open the expense, choose **Spread over months** and set the number of months. With **Accrual basis** switched on in **Budget**, budgets, totals and charts count an equal share each month. The account balance still drops on the day you paid." },
            { p: "If you cancel early, **Close early** ends the spread on a date and can book a partial refund for the part you didn’t use." },
          ],
        },
        {
          id: "budget",
          title: "Budget",
          keywords: ["limit", "monthly", "spending", "over budget", "category", "plan"],
          mock: "budget",
          blocks: [
            { p: "A budget is a monthly limit on an expense category. The bar fills as you spend and turns red, with the amount, when you go over." },
            { steps: [
              "Open **Budget** and choose an expense category.",
              "Enter the **Monthly limit**.",
              "Choose **Apply from this month** to repeat it every month, or **This month only** for a one-off limit.",
            ] },
            { p: "A one-month limit wins over the recurring one; **Back to the recurring limit** removes it. **Remove budget** ends the limit from a month onwards. Past months are read-only, so their limits stay as they were." },
            { tip: "Refunds reduce spending in the month they arrive." },
          ],
        },
        {
          id: "recurring",
          title: "Recurring expenses",
          keywords: ["subscription", "bill", "rent", "repeat", "monthly", "weekly", "yearly", "confirm", "skip", "match", "due"],
          blocks: [
            { p: "Bills and subscriptions that repeat. Nothing is booked until you confirm it, so you stay in control of every movement." },
            { steps: [
              "Open **Recurring** and tap **New recurring expense**.",
              "Enter the name, the account, the category and the **Expected amount**.",
              "Choose how often it **Repeats** (weekly, monthly or yearly), the **First due date** and, if it ends, the **Last due date**.",
            ] },
            { p: "When a payment is due it appears under **Due now**:" },
            { steps: [
              "**Confirm** books the expense for you.",
              "**Match** links it to an expense you already recorded in that account.",
              "**Skip** passes this time; **Undo skip** brings it back.",
            ] },
            { p: "To fix a confirmed payment, choose **Reopen recurring** on its movement. Archived recurring expenses stay under **Show archived**; deleting one keeps the payments already booked." },
          ],
        },
        {
          id: "accounts",
          title: "Accounts and categories",
          keywords: ["account", "bank", "card", "cash", "IBAN", "logo", "institution", "group", "settlement", "category", "rules", "starter", "archive", "debt", "credit card"],
          blocks: [
            { p: "**Accounts** holds where your money lives and how you group it. Each account has a type: bank account, savings account, card, brokerage, crypto, cash, debt or pension fund." },
            { steps: [
              "Tap **New account**, give it a name and a type.",
              "Optionally enter its **Current balance**. For cards and debts, enter the amount you owe.",
              "Tap **Add account**.",
            ] },
            { p: "Accounts of the same **Institution** are grouped in one row. getstead recognises the bank from the name; use **Change institution** to fix it, and **Logo** to pick or change the logo." },
            { p: "For a brokerage or crypto account, **Set settlement account** tells getstead which bank account its cash moves through." },
            { p: "An account or category with movements can’t be deleted: **Archive** it instead. It keeps its history and disappears from new entries." },
            { p: "**Categories** are expense or income. **Category rules** remember a word or phrase and suggest a category when it appears in a description." },
          ],
        },
      ],
    },
    {
      id: "net-worth",
      title: "Net worth",
      topics: [
        {
          id: "net-worth",
          title: "Net worth and balance checks",
          keywords: ["assets", "liabilities", "debt", "mortgage", "balance", "check", "wealth", "patrimonio", "trend"],
          mock: "netWorth",
          blocks: [
            { p: "**Net worth** is your assets minus what you owe, across all accounts, investments and properties. The chart shows it over a month, three months, the year or since you started; the change includes savings as well as market moves." },
            { p: "Balances come from your movements. To align an account with your bank, record a balance check:" },
            { steps: [
              "In **Net worth** tap **Record balance**.",
              "Choose the account and the date, and enter the end-of-day balance.",
            ] },
            { p: "Movements on that date are already included and later movements update it automatically. Recording the same account and date again replaces the check." },
            { tip: "Closing an account? Record a zero balance, then archive it." },
          ],
        },
        {
          id: "investments",
          title: "Investments",
          keywords: ["portfolio", "stock", "ETF", "fund", "bond", "BTP", "crypto", "buy", "sell", "dividend", "coupon", "price", "quote", "ISIN", "ticker", "Yahoo", "pension"],
          mock: "investments",
          blocks: [
            { p: "Track holdings, transactions and prices in EUR. You need a brokerage or crypto account first." },
            { steps: [
              "In **Investments** tap **Add instrument**: name, kind (stock, ETF, fund, bond, crypto…), and optionally symbol and ISIN.",
              "To get daily prices, choose **Link market quote** and search by **Ticker or ISIN**. Otherwise record a **Manual price**.",
              "Tap **Add transaction**: buy, sell, dividend or coupon, with date, quantity and the EUR amounts you actually paid or received.",
            ] },
            { p: "For a buy, enter the total amount including fees. For a sell, a dividend or a coupon, enter the amount before fees and withholding, then the fees and withholding apart. If you trade the same instrument twice in one day, **Same-day order** sets which came first." },
            { p: "Investment transactions stay out of cash flow and budgets. Record money you move into the brokerage account as a normal transfer, and don’t add a cash-flow movement for the trade itself." },
            { p: "**Sync prices** fetches the latest closes. Holdings without a price are valued at cost. Pension funds are valued at their latest balance check." },
          ],
        },
        {
          id: "taxes",
          title: "Tax estimates",
          keywords: ["tax", "capital gains", "26%", "12.5%", "withholding", "plusvalenze", "realised"],
          blocks: [
            { p: "**Estimated capital gains tax** applies 12.5% to Italian government bonds and 26% to everything else, other bonds included, on realised gains and losses." },
            { tip: "It is an indicative estimate, not a tax statement. getstead records what you did and never tells you what to buy." },
          ],
        },
      ],
    },
    {
      id: "property",
      title: "Property",
      topics: [
        {
          id: "property",
          title: "Properties and valuations",
          keywords: ["home", "house", "flat", "real estate", "valuation", "ownership", "mortgage", "sold", "rent", "address"],
          mock: "property",
          blocks: [
            { steps: [
              "In **Property** tap **+** (**Add a property**).",
              "Enter the name, the type and **Your ownership (%)**, for example 50 for half.",
              "Optionally link the mortgage’s debt account and add the address, which is stored encrypted.",
              "Open the property and tap **+** next to **Estimated value** (**Record valuation**) with your estimate of its full value.",
            ] },
            { p: "Your share of the latest valuation counts in net worth; without a valuation the property counts as zero. When you sell, tap **Edit** next to the property name, set **Sold on** and record the proceeds as a normal movement." },
            { tip: "Rental or other income: record it as a normal income movement and mention the property in the description." },
          ],
        },
        {
          id: "condominium",
          title: "Condominium",
          keywords: ["condo", "millesimi", "instalments", "fees", "costs", "administrator", "assembly", "statement", "history", "adjustment", "categories"],
          blocks: [
            { p: "**Millesimi tables** keep your share of each building table, for example General or Lift. They don’t change net worth." },
            { p: "**Instalments** are the condominium fees. In the **Condominium** card, **+** next to **Instalments** (**Add schedule**) creates a recurring expense: confirm each instalment in **Recurring** and it is booked once. Include balancing payments and extraordinary works in the instalment amount." },
            { p: "**Condominium costs** sums the year: what is **Paid**, what is **Overdue**, what is **Upcoming** and the **Expected total**. Move between years with the arrows." },
            { p: "Open a property and choose **Add statement** under **Condominium cost history**. Choose the first and last month of a completed period. It can span two years but cannot overlap another statement for this property. These records leave instalments, transactions and budgets unchanged." },
            { p: "In **Simple** mode, enter your share before the **Adjustment**. A debit increases the **Final cost** and a credit reduces it. For example, a €1,200 total with a €100 debit gives a final cost of €1,300." },
            { p: "In **Advanced** mode, use **Manage categories** to create, rename, archive or restore categories for this property. The amounts must add up to the statement total before the adjustment. **Save and add another** keeps the categories and prepares the preceding period with blank amounts." },
            { p: "You can enter amounts for up to 200 categories per statement. If another tab changes the statement before you save or delete it, reload the page and review the latest version before trying again." },
            { p: "Compare final costs or choose a category under **Chart by**. Gaps mark periods without a breakdown. The monthly average uses the latest period’s length. Changes compare consecutive periods of equal length. Expand a statement to review, edit or delete it." },
          ],
        },
        {
          id: "bills",
          title: "Utility bills and contracts",
          keywords: ["bill", "electricity", "gas", "internet", "utility", "provider", "contract", "raw material", "history", "chart", "yearly"],
          blocks: [
            { steps: [
              "Open a property and, in the **Utilities** card, tap **+** next to **Utility bills** (**Add a bill**).",
              "Choose the type (electricity, gas or internet), the **Provider**, the period and the **Due date**, and enter the total.",
              "For electricity and gas you can also enter the **Raw-material cost**, the energy or gas part of the total.",
            ] },
            { p: "Bills are a history: each one counts in the year its billed period ends, and they are not linked to movements. The chart compares yearly totals by utility; under it you see the bills of the year chosen with the arrows at the top of the page." },
            { p: "Keep each supply contract under **Contracts** in the **Utilities** card: tap **+** to add one, **Edit** to correct it. **Renew** creates a new period and keeps the previous one, so older bills stay on record." },
          ],
        },
      ],
    },
    {
      id: "profile-settings",
      title: "Profile and settings",
      topics: [
        {
          id: "profile",
          title: "Profile and security",
          keywords: ["account", "email", "password", "2FA", "OTP", "TOTP", "authenticator", "two-step", "sign out", "name"],
          blocks: [
            { p: "Open the menu with your name and choose **Profile**. Here you change your **Display name**, your email and your password. Changing the email asks for your **Current password**. A new password needs at least 15 characters and signs out your other sessions." },
            { p: "To turn on **Two-step verification**:" },
            { steps: [
              "Tap **Enable**.",
              "Scan the QR code with an authenticator app, or type the setup key.",
              "Enter the **Six-digit code** within five minutes.",
            ] },
            { tip: "If an administrator reset your password, you sign in with a temporary password and must choose a new one before using the app." },
          ],
        },
        {
          id: "settings",
          title: "Settings",
          keywords: ["theme", "dark", "light", "glass", "transparency", "language", "italian", "english", "cash", "backup", "export", "restore", "JSON"],
          blocks: [
            { p: "Open the menu with your name and choose **Settings**." },
            { p: "**Theme**: match your device, light or dark. **Liquid Glass transparency**: from 0% (opaque) to 100%. Both are saved in this browser. **Language**: English or Italian." },
            { p: "**Cash in reports**: **Exclude cash movements** keeps cash accounts out of income, expenses, budgets and trends. Cash balances and net worth still include them." },
            { p: "**Backup**. Enter your **Current password** and a different **Backup passphrase** of at least 15 characters. Repeat it and select **Download backup**. Keep the passphrase safe. Losing it makes the encrypted .stead file unrecoverable." },
            { p: "In **Restore from a backup**, choose a .stead file and enter its original passphrase, even if your account password has changed. Older unencrypted JSON backups still work. Restore requires an empty account." },
            { p: "Select **Download offline tool** and keep getstead-unlock.html with your backup. Open the HTML file in a browser, choose the .stead file, enter its passphrase and select **Decrypt and download JSON**. You can do this offline without a getstead account. Store the unencrypted JSON securely." },
            { p: "Restore rejects version 7 files with missing condominium history sections and statements with more than 200 categories. Older backups can still be restored without those sections." },
          ],
        },
        {
          id: "automation",
          title: "API and Shortcuts",
          keywords: ["API", "token", "shortcut", "iPhone", "automation", "script", "bearer", "integration"],
          blocks: [
            { p: "Add movements from an iPhone Shortcut or a script without opening the app. A token can only read the names of your accounts and categories and add movements: it can’t read balances or movements." },
            { steps: [
              "In **Settings** open **Manage API** and switch on **Allow API access**. It is off by default.",
              "Create a token with a name and an expiry, and copy it right away: it is shown only once.",
              "Tap **Open the Shortcut guide** and follow the steps: every value has a Copy button.",
            ] },
            { p: "You can pause, resume or revoke each token. Changing your password or two-step verification revokes them all. A movement identical to one added in the last two minutes is not added twice." },
          ],
        },
      ],
    },
    {
      id: "faq",
      title: "Questions",
      topics: [
        {
          id: "faq-bank",
          title: "Does it connect to my bank?",
          keywords: ["bank sync", "open banking", "import", "CSV", "Excel", "automatic"],
          blocks: [{ p: "No. You enter movements yourself, or send them from a Shortcut through the API. There is no CSV or Excel import yet." }],
        },
        {
          id: "faq-free",
          title: "Is getstead free?",
          keywords: ["price", "cost", "paid", "subscription", "waitlist", "invitation"],
          blocks: [{ p: "It’s by invitation for now, and there’s nothing to pay. Join the waitlist on the home page and you’ll hear when there’s room." }],
        },
        {
          id: "faq-advice",
          title: "Does it tell me what to invest in?",
          keywords: ["advice", "recommendation", "financial advisor"],
          blocks: [{ p: "No. It records what you bought and sold and shows the result. Tax figures are indicative estimates." }],
        },
        {
          id: "faq-export",
          title: "Can I take my data with me?",
          keywords: ["export", "download", "backup", "JSON", "portability"],
          blocks: [{ p: "Yes. In **Settings**, **Download backup** creates an encrypted .stead file whenever you like, and you can restore it into a fresh account." }],
        },
      ],
    },
  ],
};

const it: GuideCopy = {
  metaTitle: "Guida",
  metaDescription: "Come usare getstead: conti, movimenti, budget, spese ricorrenti, patrimonio, investimenti, immobili e impostazioni, passo per passo.",
  title: "Guida",
  lead: "Come funziona ogni sezione e come impostarla. Cerca una parola o scegli un argomento dall’indice.",
  searchLabel: "Cerca nella guida",
  searchPlaceholder: "Es. giroconto, budget, 2FA",
  clear: "Cancella la ricerca",
  contents: "Indice",
  results: (count: number) => (count === 1 ? "1 argomento trovato" : `${count} argomenti trovati`),
  noResults: "Nessun argomento corrisponde a questa ricerca. Prova con un’altra parola.",
  foundBy: "Trovato per",
  example: "Esempio con cifre inventate",
  openApp: "Apri l’app",
  helpFor: (section: string) => `Guida: ${section} (si apre in una nuova scheda)`,
  chapters: [
    {
      id: "getting-started",
      title: "Primi passi",
      topics: [
        {
          id: "first-steps",
          title: "Da dove iniziare",
          keywords: ["inizio", "iniziare", "configurazione", "partire", "nuovo"],
          blocks: [
            { p: "getstead mostra a che punto sei con i soldi a partire da quello che inserisci: non serve collegare la banca. Per partire bene bastano una decina di minuti." },
            { steps: [
              "Apri **Conti** e aggiungi con **Nuovo conto** ogni posto in cui tieni i soldi: conto corrente, carta, contanti, conto deposito, titoli, cripto, fondo pensione o debito. Inserisci il **Saldo attuale** così i totali partono giusti.",
              "Nella stessa pagina tocca **Aggiungi categorie iniziali** per avere un set pronto. Rinomina o archivia quelle che non ti servono.",
              "Apri **Flussi di cassa** e registra i primi movimenti con **Nuovo movimento**.",
              "Apri **Budget** e dai un limite mensile alle categorie che vuoi tenere d’occhio.",
              "Se investi o hai una casa, aggiungili in **Investimenti** e **Immobili**.",
            ] },
            { tip: "La **Home** si riempie man mano. Tornaci ogni pochi giorni per vedere come va il mese." },
          ],
        },
        {
          id: "phone",
          title: "Usarlo sul telefono",
          keywords: ["mobile", "cellulare", "smartphone", "iPhone", "Android", "schermata home", "app", "installare", "schede"],
          blocks: [
            { p: "Non c’è un’app da installare: getstead è un sito che funziona sul telefono. Dal menu di condivisione del browser scegli **Aggiungi alla schermata Home** per aprirlo come un’app." },
            { p: "Sul telefono la barra in basso ha quattro schede: **Home**, **Flussi**, **Patrimonio** e **Casa**. Sotto il titolo di ogni pagina, delle piccole schede portano alle pagine del gruppo, ad esempio **Movimenti**, **Budget**, **Ricorrenti** e **Conti** dentro Flussi." },
          ],
        },
        {
          id: "data-security",
          title: "I tuoi dati e la sicurezza",
          keywords: ["privacy", "cifratura", "crittografia", "GDPR", "UE", "europa", "sessione", "amministratore", "sicuro"],
          blocks: [
            { p: "Le descrizioni dei movimenti e gli indirizzi degli immobili vengono cifrati prima di arrivare al database, che si trova nell’UE. Ogni riga appartiene al tuo account: un amministratore vede che il tuo account esiste, ma non cosa contiene." },
            { p: "Resti connesso per 30 giorni dall’ultima visita, e mai oltre 90 giorni dall’accesso. Attiva la **Verifica in due passaggi** nel Profilo per un accesso più sicuro." },
          ],
        },
      ],
    },
    {
      id: "cash-flow",
      title: "Flussi di cassa",
      topics: [
        {
          id: "overview",
          title: "Home",
          keywords: ["panoramica", "riepilogo", "dashboard", "nascondi importi", "privacy", "S&P 500", "VIX"],
          mock: "overview",
          blocks: [
            { p: "La **Home** riassume tutto: il patrimonio per gruppi, le entrate e le uscite del mese, l’andamento degli ultimi sei mesi, i budget, gli ultimi movimenti e, se investi, il portafoglio confrontato con l’S&P 500." },
            { p: "Quando una spesa ricorrente è in scadenza compare la scheda **Da rivedere**: tocca **Rivedi** per confermarla." },
            { tip: "Stai mostrando l’app a qualcuno? Il pulsante con l’occhio **Nascondi importi** sfoca tutte le cifre finché non lo tocchi di nuovo." },
          ],
        },
        {
          id: "movements",
          title: "Movimenti",
          keywords: ["transazione", "spesa", "uscita", "entrata", "aggiungere", "registrare", "categoria", "calcolo", "annullare", "modificare"],
          blocks: [
            { p: "Un movimento è denaro che entra o esce da uno dei tuoi conti. Ogni movimento appartiene a un conto, quindi prima aggiungi un conto." },
            { steps: [
              "In **Flussi di cassa** tocca **Nuovo movimento**.",
              "Scegli **Uscita**, **Entrata**, **Giroconto** o **Rimborso**.",
              "Inserisci l’importo. Puoi scrivere un calcolo, come 12,50 + 5 - 2, e il totale si calcola da solo.",
              "Scegli il conto, la data, una descrizione e una categoria. Vedi solo le categorie del tipo giusto: di spesa per un’uscita o un rimborso, di entrata per un’entrata. Con **+ Nuova categoria** ne crei una di quel tipo al momento.",
              "Tocca **Aggiungi movimento**.",
            ] },
            { p: "**Flusso del mese** mostra dove sono andate le entrate del mese in un grafico a flusso: da **Entrate** a **Uscite** e **Risparmio**, e da **Uscite** alle categorie più grandi (le più piccole sono raggruppate in **Altre**). Se spendi più di quanto guadagni compare un **Disavanzo** a sinistra. I giroconti non sono conteggiati." },
            { p: "Sul telefono il grafico si adatta alla larghezza dello schermo, con etichette e importi sotto il diagramma. Usa il pulsante con l’occhio **Nascondi importi** nella scheda per nascondere o mostrare il grafico." },
            { p: "Usa le frecce in alto per passare da un mese all’altro. Il menu **Altre azioni** di ogni movimento permette di modificarlo, di annullarlo con **Annulla** (smette di contare ma resta visibile) o di ripristinarlo con **Ripristina**." },
            { tip: "Spunta **Ricorda una parola o frase per questa categoria**: la prossima volta che quella parola compare in una descrizione, la categoria ti viene suggerita." },
          ],
        },
        {
          id: "movement-history",
          title: "Storico e filtri dei movimenti",
          keywords: ["storico", "filtro", "filtrare", "cercare", "passato", "annullati", "eliminare", "pagine"],
          blocks: [
            { p: "**Vedi tutti** su un elenco di Flussi di cassa apre lo **Storico movimenti**: tutti i movimenti, con filtri per tipo, periodo, conto e categoria, e la scelta dei **Movimenti per pagina**." },
            { p: "I movimenti annullati sono elencati a parte. **Elimina definitivamente** ne cancella uno per sempre, e un pulsante apposito li cancella tutti. Eliminarli può anche sbloccare un conto o una categoria che non si potevano cancellare." },
          ],
        },
        {
          id: "transfers",
          title: "Giroconti tra i tuoi conti",
          keywords: ["giroconto", "trasferimento", "spostare soldi", "abbinare", "risparmi", "tra conti", "transfer"],
          blocks: [
            { p: "I soldi che sposti tra i tuoi conti non sono né entrate né uscite, quindi i giroconti restano fuori dai totali del mese e dai budget." },
            { steps: [
              "Tocca **Nuovo movimento** e scegli **Giroconto**.",
              "Scegli il **Conto di partenza** e il **Conto di arrivo**.",
              "Imposta la **Data di partenza**. Se i soldi arrivano dopo, imposta anche la **Data di arrivo**; lasciala vuota per lo stesso giorno.",
              "Tocca **Aggiungi giroconto**.",
            ] },
            { p: "Hai già registrato i due lati come movimenti separati? Aprine uno, scegli **Abbina come giroconto** e indica il movimento con l’importo opposto nell’altro conto. **Separa** li divide di nuovo." },
          ],
        },
        {
          id: "refunds-spread",
          title: "Rimborsi e spese ripartite",
          keywords: ["rimborso", "competenza", "ripartire", "prepagato", "abbonamento", "annuale", "accrual"],
          blocks: [
            { p: "Un **Rimborso** è denaro che torna per un acquisto. Scegli la categoria di spesa rimborsata: la spesa di quella categoria si riduce nel mese in cui arrivano i soldi." },
            { p: "Hai pagato un anno in anticipo? Apri la spesa, scegli **Ripartisci su più mesi** e indica quanti mesi. Con **Competenza** attiva in **Budget**, budget, totali e grafici contano una quota uguale ogni mese. Il saldo del conto scende comunque il giorno del pagamento." },
            { p: "Se disdici prima, **Chiudi in anticipo** chiude la ripartizione a una data e può registrare un rimborso parziale per la parte non usata." },
          ],
        },
        {
          id: "budget",
          title: "Budget",
          keywords: ["limite", "mensile", "spese", "sforamento", "categoria", "pianificare"],
          mock: "budget",
          blocks: [
            { p: "Un budget è un limite mensile su una categoria di spesa. La barra si riempie man mano che spendi e diventa rossa, con l’importo, quando lo superi." },
            { steps: [
              "Apri **Budget** e scegli una categoria di spesa.",
              "Inserisci il **Limite mensile**.",
              "Scegli **Applica da questo mese** per ripeterlo ogni mese, oppure **Solo questo mese** per un limite una tantum.",
            ] },
            { p: "Il limite di un singolo mese prevale su quello ricorrente; **Torna al limite ricorrente** lo toglie. **Rimuovi budget** chiude il limite da un certo mese in poi. I mesi passati sono di sola lettura, così i loro limiti restano com’erano." },
            { tip: "I rimborsi riducono la spesa nel mese in cui arrivano." },
          ],
        },
        {
          id: "recurring",
          title: "Spese ricorrenti",
          keywords: ["abbonamento", "bolletta", "affitto", "ripetere", "mensile", "settimanale", "annuale", "conferma", "salta", "abbina", "scadenza"],
          blocks: [
            { p: "Bollette e abbonamenti che si ripetono. Niente viene registrato finché non lo confermi, così ogni movimento resta sotto il tuo controllo." },
            { steps: [
              "Apri **Ricorrenti** e tocca **Nuova spesa ricorrente**.",
              "Inserisci il nome, il conto, la categoria e l’**Importo previsto**.",
              "Scegli ogni quanto **Si ripete** (settimanale, mensile o annuale), la **Prima scadenza** e, se finisce, l’**Ultima scadenza**.",
            ] },
            { p: "Quando un pagamento è dovuto compare in **In scadenza**:" },
            { steps: [
              "**Conferma** registra la spesa per te.",
              "**Abbina** la collega a una spesa che hai già registrato su quel conto.",
              "**Salta** la salta per questa volta; **Annulla salto** la ripristina.",
            ] },
            { p: "Per correggere un pagamento confermato, scegli **Riapri ricorrente** sul suo movimento. Le spese ricorrenti archiviate restano in **Vedi archiviate**; eliminarne una conserva i pagamenti già registrati." },
          ],
        },
        {
          id: "accounts",
          title: "Conti e categorie",
          keywords: ["conto", "banca", "carta", "contanti", "IBAN", "logo", "istituto", "gruppo", "regolamento", "categoria", "regole", "iniziali", "archiviare", "debito", "carta di credito"],
          blocks: [
            { p: "In **Conti** tieni dove sono i tuoi soldi e come li raggruppi. Ogni conto ha un tipo: conto corrente, conto deposito, carta, titoli, cripto, contanti, debito o fondo pensione." },
            { steps: [
              "Tocca **Nuovo conto**, dagli un nome e un tipo.",
              "Se vuoi, inserisci il **Saldo attuale**. Per carte e debiti indica quanto devi.",
              "Tocca **Aggiungi conto**.",
            ] },
            { p: "I conti dello stesso **Istituto** sono raggruppati in una riga. getstead riconosce la banca dal nome; usa **Cambia istituto** per correggerla e **Logo** per scegliere o cambiare il logo." },
            { p: "Per un conto titoli o cripto, **Imposta il conto di regolamento** indica su quale conto corrente passa la sua liquidità." },
            { p: "Un conto o una categoria con movimenti non si possono eliminare: archiviali con **Archivia**. Mantengono lo storico e spariscono dai nuovi inserimenti." },
            { p: "Le **Categorie** sono di spesa o di entrata. Le **Regole per le categorie** ricordano una parola o frase e suggeriscono la categoria quando compare in una descrizione." },
          ],
        },
      ],
    },
    {
      id: "net-worth",
      title: "Patrimonio",
      topics: [
        {
          id: "net-worth",
          title: "Patrimonio e verifiche del saldo",
          keywords: ["attività", "passività", "debito", "mutuo", "saldo", "verifica", "ricchezza", "net worth", "andamento"],
          mock: "netWorth",
          blocks: [
            { p: "Il **Patrimonio** è quello che possiedi meno quello che devi, su tutti i conti, gli investimenti e gli immobili. Il grafico lo mostra su un mese, tre mesi, l’anno o dall’inizio; la variazione comprende i risparmi oltre ai movimenti di mercato." },
            { p: "I saldi derivano dai movimenti. Per allineare un conto con la banca, registra una verifica del saldo:" },
            { steps: [
              "In **Patrimonio** tocca **Registra saldo**.",
              "Scegli il conto e la data, e inserisci il saldo a fine giornata.",
            ] },
            { p: "I movimenti di quella data sono già compresi e quelli successivi lo aggiornano da soli. Registrare di nuovo lo stesso conto e la stessa data sostituisce la verifica." },
            { tip: "Chiudi un conto? Registra un saldo pari a zero, poi archivialo." },
          ],
        },
        {
          id: "investments",
          title: "Investimenti",
          keywords: ["portafoglio", "azioni", "ETF", "fondo", "obbligazioni", "BTP", "cripto", "acquisto", "vendita", "dividendo", "cedola", "prezzo", "quotazione", "ISIN", "ticker", "Yahoo", "pensione"],
          mock: "investments",
          blocks: [
            { p: "Segui posizioni, operazioni e prezzi in EUR. Prima ti serve un conto titoli o cripto." },
            { steps: [
              "In **Investimenti** tocca **Aggiungi strumento**: nome, tipo (azione, ETF, fondo, obbligazione, cripto…) e, se vuoi, simbolo e ISIN.",
              "Per avere i prezzi giornalieri scegli **Collega quotazione** e cerca per **Ticker o ISIN**. Altrimenti registra un **Prezzo manuale**.",
              "Tocca **Aggiungi operazione**: acquisto, vendita, dividendo o cedola, con data, quantità e gli importi in EUR che hai davvero pagato o ricevuto.",
            ] },
            { p: "Per un acquisto inserisci l’importo totale comprese le commissioni. Per vendite, dividendi e cedole inserisci l’importo prima di commissioni e ritenute, e poi commissioni e ritenute a parte. Se operi due volte sullo stesso strumento nello stesso giorno, **Ordine nella giornata** indica quale viene prima." },
            { p: "Le operazioni di investimento restano fuori da flussi di cassa e budget. Registra i soldi che sposti sul conto titoli come un normale giroconto, e non aggiungere un movimento di cassa per l’operazione stessa." },
            { p: "**Sincronizza prezzi** scarica le ultime chiusure. Le posizioni senza prezzo sono valutate al costo. I fondi pensione sono valutati all’ultima verifica del saldo." },
          ],
        },
        {
          id: "taxes",
          title: "Stime fiscali",
          keywords: ["tasse", "imposte", "plusvalenze", "minusvalenze", "26%", "12,5%", "ritenuta", "capital gain"],
          blocks: [
            { p: "L’**Imposta stimata sulle plusvalenze** applica il 12,5% ai titoli di Stato italiani e il 26% a tutto il resto, comprese le altre obbligazioni, su plusvalenze e minusvalenze realizzate." },
            { tip: "È una stima indicativa, non una dichiarazione fiscale. getstead registra quello che hai fatto e non ti dice mai cosa comprare." },
          ],
        },
      ],
    },
    {
      id: "property",
      title: "Casa e immobili",
      topics: [
        {
          id: "property",
          title: "Immobili e valutazioni",
          keywords: ["casa", "appartamento", "immobile", "valutazione", "proprietà", "quota", "mutuo", "venduto", "affitto", "indirizzo"],
          mock: "property",
          blocks: [
            { steps: [
              "In **Immobili** tocca **+** (**Aggiungi un immobile**).",
              "Inserisci il nome, il tipo e la **Tua proprietà (%)**, ad esempio 50 per metà.",
              "Se vuoi, collega il conto debito del mutuo e aggiungi l’indirizzo, che viene salvato cifrato.",
              "Apri l’immobile e tocca **+** accanto a **Valore stimato** (**Registra valutazione**) con la tua stima del valore intero.",
            ] },
            { p: "La tua quota dell’ultima valutazione conta nel patrimonio; senza valutazione l’immobile vale zero. Quando vendi, tocca **Modifica** accanto al nome dell’immobile, imposta **Venduto il** e registra l’incasso come un normale movimento." },
            { tip: "Affitti o altre entrate: registrali come un normale movimento di entrata e indica l’immobile nella descrizione." },
          ],
        },
        {
          id: "condominium",
          title: "Condominio",
          keywords: ["condominio", "millesimi", "rate", "spese", "costi", "amministratore", "assemblea", "storico", "rendiconto", "esercizio", "conguaglio", "categorie"],
          blocks: [
            { p: "Le **Tabelle millesimali** conservano la tua quota per ogni tabella dell’edificio, ad esempio Generale o Ascensore. Non cambiano il patrimonio." },
            { p: "Le **Rate** sono le spese condominiali. Nella scheda **Condominio**, **+** accanto a **Rate** (**Aggiungi piano**) crea una spesa ricorrente: conferma ogni rata in **Ricorrenti** e viene registrata una volta sola. Includi conguagli e lavori straordinari nell’importo della rata." },
            { p: "I **Costi condominiali** sommano l’anno: quanto è **Pagato**, quanto è **Scaduto**, quanto è **Da pagare** e il **Totale previsto**. Passa da un anno all’altro con le frecce." },
            { p: "Apri un immobile e scegli **Aggiungi esercizio** in **Storico spese condominiali**. Seleziona il mese iniziale e quello finale di un esercizio concluso. Può coprire due anni, ma non sovrapporsi a un altro esercizio dello stesso immobile. Lo storico lascia invariati rate, movimenti e budget." },
            { p: "In modalità **Semplice** inserisci la tua quota prima del **Conguaglio**. Il debito aumenta il **Costo finale** e il credito lo riduce. Ad esempio, con un totale di 1.200 € e un debito di 100 € il costo finale è 1.300 €." },
            { p: "In modalità **Avanzata** apri **Gestisci categorie** per creare, rinominare, archiviare o ripristinare le categorie dell’immobile. La somma delle voci deve coincidere con il totale prima del conguaglio. **Salva e aggiungi un altro** mantiene le categorie e prepara il periodo precedente con gli importi vuoti." },
            { p: "Puoi inserire importi per un massimo di 200 categorie per esercizio. Se un’altra scheda modifica l’esercizio prima che tu lo salvi o lo elimini, ricarica la pagina e controlla la versione aggiornata prima di riprovare." },
            { p: "Con **Mostra nel grafico** confronti i costi finali o una singola categoria. Gli spazi vuoti indicano esercizi senza ripartizione. La media mensile usa la durata dell’ultimo esercizio. La variazione confronta esercizi consecutivi della stessa durata. Apri un esercizio per consultarlo, modificarlo o eliminarlo." },
          ],
        },
        {
          id: "bills",
          title: "Bollette e contratti",
          keywords: ["bolletta", "luce", "elettricità", "gas", "internet", "utenze", "fornitore", "contratto", "materia prima", "storico", "grafico", "annuale"],
          blocks: [
            { steps: [
              "Apri un immobile e, nella scheda **Utenze**, tocca **+** accanto a **Bollette** (**Aggiungi una bolletta**).",
              "Scegli il tipo (luce, gas o internet), il **Fornitore**, il periodo e la **Scadenza**, e inserisci il totale.",
              "Per luce e gas puoi indicare anche il **Costo materia prima**, la parte di energia o gas del totale.",
            ] },
            { p: "Le bollette sono uno storico: ognuna conta nell’anno in cui termina il periodo fatturato e non è collegata ai movimenti. Il grafico confronta i totali annui per utenza; sotto trovi le bollette dell’anno scelto con le frecce in cima alla pagina." },
            { p: "Conserva ogni contratto di fornitura in **Contratti** nella scheda **Utenze**: tocca **+** per aggiungerlo e **Modifica** per correggerlo. **Rinnova** crea un nuovo periodo e conserva quello precedente, così le bollette più vecchie restano in archivio." },
          ],
        },
      ],
    },
    {
      id: "profile-settings",
      title: "Profilo e impostazioni",
      topics: [
        {
          id: "profile",
          title: "Profilo e sicurezza",
          keywords: ["account", "email", "password", "2FA", "OTP", "TOTP", "autenticazione", "due passaggi", "esci", "nome"],
          blocks: [
            { p: "Apri il menu con il tuo nome e scegli **Profilo**. Qui cambi il **Nome visualizzato**, l’email e la password. Per cambiare l’email serve la **Password attuale**. Una nuova password deve avere almeno 15 caratteri e chiude le altre sessioni." },
            { p: "Per attivare la **Verifica in due passaggi**:" },
            { steps: [
              "Tocca **Attiva**.",
              "Inquadra il codice QR con un’app di autenticazione, oppure scrivi la chiave di configurazione.",
              "Inserisci il **Codice a sei cifre** entro cinque minuti.",
            ] },
            { tip: "Se un amministratore ha reimpostato la tua password, accedi con una password temporanea e devi sceglierne una nuova prima di usare l’app." },
          ],
        },
        {
          id: "settings",
          title: "Impostazioni",
          keywords: ["tema", "scuro", "chiaro", "vetro", "trasparenza", "lingua", "italiano", "inglese", "contanti", "backup", "esportare", "ripristinare", "JSON"],
          blocks: [
            { p: "Apri il menu con il tuo nome e scegli **Impostazioni**." },
            { p: "**Tema**: come il dispositivo, chiaro o scuro. **Trasparenza Liquid Glass**: da 0% (opaco) a 100%. Entrambi restano salvati in questo browser. **Lingua**: inglese o italiano." },
            { p: "**Contanti nei riepiloghi**: **Escludi i movimenti in contanti** tiene i conti in contanti fuori da entrate, uscite, budget e andamenti. I saldi in contanti e il patrimonio li includono comunque." },
            { p: "**Backup**. Inserisci la **Password attuale** e una **Frase segreta del backup** diversa di almeno 15 caratteri. Ripetila e seleziona **Scarica il backup**. Conservala al sicuro. Se la perdi, il file .stead cifrato è irrecuperabile." },
            { p: "In **Ripristina da un backup**, scegli il file .stead e inserisci la frase segreta originale, anche se hai cambiato la password dell’account. Puoi ancora importare i vecchi JSON in chiaro. Il ripristino richiede un account vuoto." },
            { p: "Seleziona **Scarica lo strumento offline** e conserva getstead-unlock.html insieme al backup. Apri il file HTML nel browser, scegli il file .stead, inserisci la frase segreta e seleziona **Decifra e scarica il JSON**. Puoi farlo offline anche senza un account getstead. Conserva il JSON in chiaro in un luogo sicuro." },
            { p: "Il ripristino rifiuta i file di versione 7 se mancano sezioni dello storico condominiale e gli esercizi con più di 200 categorie. I backup precedenti restano validi anche senza queste sezioni." },
          ],
        },
        {
          id: "automation",
          title: "API e Comandi Rapidi",
          keywords: ["API", "token", "comandi rapidi", "shortcut", "iPhone", "automazione", "script", "bearer", "integrazione"],
          blocks: [
            { p: "Aggiungi movimenti da un Comando Rapido dell’iPhone o da uno script senza aprire l’app. Un token può solo leggere i nomi di conti e categorie e aggiungere movimenti: non può leggere saldi o movimenti." },
            { steps: [
              "In **Impostazioni** apri **Gestisci API** e attiva **Consenti l'accesso API**. Di norma è spento.",
              "Crea un token con un nome e una scadenza, e copialo subito: viene mostrato una sola volta.",
              "Tocca **Apri la guida ai Comandi Rapidi** e segui i passaggi: ogni valore ha il pulsante Copia.",
            ] },
            { p: "Puoi mettere in pausa, riattivare o revocare ogni token. Cambiare la password o la verifica in due passaggi li revoca tutti. Un movimento identico a uno aggiunto negli ultimi due minuti non viene aggiunto due volte." },
          ],
        },
      ],
    },
    {
      id: "faq",
      title: "Domande",
      topics: [
        {
          id: "faq-bank",
          title: "Si collega alla mia banca?",
          keywords: ["sincronizzazione", "open banking", "importare", "CSV", "Excel", "automatico"],
          blocks: [{ p: "No. I movimenti li inserisci tu, oppure li invii da un Comando Rapido tramite l’API. Per ora non c’è l’import da CSV o Excel." }],
        },
        {
          id: "faq-free",
          title: "getstead è gratuito?",
          keywords: ["prezzo", "costo", "pagamento", "abbonamento", "lista d'attesa", "invito"],
          blocks: [{ p: "Per ora si entra su invito e non c’è nulla da pagare. Entra in lista d’attesa dalla home e ti scriveremo quando c’è posto." }],
        },
        {
          id: "faq-advice",
          title: "Mi dice in cosa investire?",
          keywords: ["consiglio", "consulenza", "raccomandazione", "consulente"],
          blocks: [{ p: "No. Registra quello che hai comprato e venduto e ne mostra il risultato. Le cifre fiscali sono stime indicative." }],
        },
        {
          id: "faq-export",
          title: "Posso portare via i miei dati?",
          keywords: ["esportare", "scaricare", "backup", "JSON", "portabilità"],
          blocks: [{ p: "Sì. In **Impostazioni**, **Scarica il backup** crea un file .stead cifrato quando vuoi, e puoi ripristinarlo in un account nuovo." }],
        },
      ],
    },
  ],
};

export const guideCopy: Record<Locale, GuideCopy> = { en, it };
