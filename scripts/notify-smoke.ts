// Sends notify-flow's built-in `welcome` email to one address, to check the URL, the key and SMTP end to end.
// Usage: npm run notify:smoke -- you@example.com  (reads the NOTIFY_FLOW_* variables from .env / .env.local)

import { missingNotifyConfig, NotifyError, sendEmail } from "../server/notify/client.ts";

const to = process.argv[2];
if (!to || !to.includes("@")) {
  console.error("Usage: npm run notify:smoke -- you@example.com");
  process.exit(1);
}
const missing = missingNotifyConfig();
if (missing.length) {
  console.error(`Set ${missing.join(", ")} in .env.local first.`);
  process.exit(1);
}

try {
  const id = await sendEmail({ template: "welcome", to, locale: "en", variables: { name: "smoke test" }, idempotencyKey: `smoke:${Date.now()}` });
  console.log(`submitted: ${id}. Check the inbox, and the spam folder too.`);
} catch (error) {
  console.error(error instanceof NotifyError ? `failed: ${error.status} ${error.code}` : "failed: unexpected error");
  process.exit(1);
}
