// Uploads getstead's custom notify-flow templates (the ones notify-flow does not ship) in every app language.
// Idempotent: PUT replaces a template, so run it again after changing the copy here.
// Usage: npm run notify:templates  (reads NOTIFY_FLOW_URL and NOTIFY_FLOW_API_KEY from .env / .env.local)

import { missingNotifyConfig } from "../server/notify/client.ts";

type Copy = { subject: string; lines: string[] };

const TEMPLATES: Record<string, Record<"en" | "it", Copy>> = {
  "email-changed": {
    en: {
      subject: "The email address of your {{appName}} account changed",
      lines: [
        "Hi {{name}},",
        "the email address of your {{appName}} account has just been changed. This is the last email sent to this address: from now on, notices go to the new one.",
        "If you did not do this, contact the administrator right away to get your account back.",
      ],
    },
    it: {
      subject: "L'indirizzo email del tuo account {{appName}} è cambiato",
      lines: [
        "Ciao {{name}},",
        "l'indirizzo email del tuo account {{appName}} è appena stato cambiato. Questa è l'ultima email inviata a questo indirizzo: da ora gli avvisi arriveranno a quello nuovo.",
        "Se non hai fatto tu questa modifica, contatta subito l'amministratore per recuperare l'account.",
      ],
    },
  },
  "totp-enabled": {
    en: {
      subject: "Two-step verification is on for {{appName}}",
      lines: [
        "Hi {{name}},",
        "two-step verification is now on for your {{appName}} account. From now on, signing in also asks for a code from your authenticator app.",
        "If you did not do this, change your password right away and contact the administrator.",
      ],
    },
    it: {
      subject: "Verifica in due passaggi attivata su {{appName}}",
      lines: [
        "Ciao {{name}},",
        "la verifica in due passaggi è attiva sul tuo account {{appName}}. D'ora in poi l'accesso chiederà anche un codice dalla tua app di autenticazione.",
        "Se non hai fatto tu questa modifica, cambia subito la password e contatta l'amministratore.",
      ],
    },
  },
  "totp-disabled": {
    en: {
      subject: "Two-step verification is off for {{appName}}",
      lines: [
        "Hi {{name}},",
        "two-step verification has been turned off for your {{appName}} account. Signing in now needs only your password.",
        "If you did not do this, change your password right away, turn two-step verification back on and contact the administrator.",
      ],
    },
    it: {
      subject: "Verifica in due passaggi disattivata su {{appName}}",
      lines: [
        "Ciao {{name}},",
        "la verifica in due passaggi è stata disattivata sul tuo account {{appName}}. Ora per accedere basta la password.",
        "Se non hai fatto tu questa modifica, cambia subito la password, riattiva la verifica in due passaggi e contatta l'amministratore.",
      ],
    },
  },
};

const missing = missingNotifyConfig().filter((name) => name !== "NOTIFY_FLOW_APP_NAME");
if (missing.length) {
  console.error(`Set ${missing.join(", ")} in .env.local first.`);
  process.exit(1);
}

let failed = false;
for (const [name, locales] of Object.entries(TEMPLATES)) {
  for (const [locale, { subject, lines }] of Object.entries(locales)) {
    const response = await fetch(new URL(`/v1/templates/${name}/${locale}`, process.env.NOTIFY_FLOW_URL), {
      method: "PUT",
      headers: { Authorization: `Bearer ${process.env.NOTIFY_FLOW_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        subject,
        html: lines.map((line) => `<p>${line}</p>`).join("\n"),
        text: lines.join("\n\n"),
        variables: ["appName", "name"],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const code = response.ok ? "" : ((await response.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
    console.log(`${name}/${locale}: ${response.status}${code ? ` ${code}` : ""}`);
    failed ||= !response.ok;
  }
}
process.exit(failed ? 1 : 0);
