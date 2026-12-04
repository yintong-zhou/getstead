// Security notices by email (new sign-in, password or email changed, two-step verification on or off) through notify-flow.
// They are best effort: they run after the response is sent and a failure never reaches the user. The admin log
// gets the template and the error code only; recipients, IPs and variables are never logged.

import { randomUUID } from "node:crypto";
import { after } from "next/server.js";
import { recordError } from "../admin/logs.ts";
import { db } from "../auth/database.ts";
import { localeTags, type Locale } from "../locale.ts";
import { clientAddress } from "../waitlist/service.ts";
import { missingNotifyConfig, sendEmail } from "./client.ts";

export type AlertKind = "login" | "password-changed" | "email-changed" | "totp-enabled" | "totp-disabled";

const TEMPLATES: Record<AlertKind, string> = {
  login: "login-alert",
  "password-changed": "password-changed",
  "email-changed": "email-changed",
  "totp-enabled": "totp-enabled",
  "totp-disabled": "totp-disabled",
};

/**
 * The language of the page that made the request, from the locale segment of the same-origin Referer
 * (`/it/login`). The language is not stored on the user; anything other than Italian falls back to English.
 */
export function requestLocale(headers: Headers): Locale {
  const segment = URL.parse(headers.get("referer") ?? "")?.pathname.split("/")[1];
  return segment === "it" ? "it" : "en";
}

/** "Chrome, Windows" from a User-Agent. Order matters: Edge says Chrome, Chrome says Safari, iOS says Mac OS X. */
export function describeDevice(userAgent: string | null, locale: Locale) {
  const ua = userAgent ?? "";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari" : null;
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows"
    : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  const parts = [browser, os].filter((part) => part !== null);
  return parts.length ? parts.join(", ") : locale === "it" ? "Dispositivo sconosciuto" : "Unknown device";
}

/** The app keeps one time zone for everyone (see server/cash-flow/dates.ts). */
export function formatAlertTime(at: Date, locale: Locale) {
  return new Intl.DateTimeFormat(localeTags[locale], { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Rome" }).format(at);
}

/**
 * Queues one security email for after the response. Never throws; skipped while notify-flow is not configured.
 * `to` overrides the user's current address (an email change notifies the old one).
 */
export function securityAlert(userId: string, kind: AlertKind, request: Request, to?: string) {
  if (missingNotifyConfig().length) return;
  const template = TEMPLATES[kind];
  const locale = requestLocale(request.headers);
  const at = new Date();
  // Built once per user action and reused by the client's retry, so notify-flow sends the email once.
  const idempotencyKey = kind === "login" ? `login:${randomUUID()}`
    : kind === "password-changed" ? `pwchanged:${userId}:${at.getTime()}`
    : kind === "email-changed" ? `emailchanged:${userId}:${at.getTime()}`
    : `totp:${userId}:${kind === "totp-enabled" ? "on" : "off"}:${at.getTime()}`;
  const extra: Record<string, string> = kind === "login" ? {
    device: describeDevice(request.headers.get("user-agent"), locale),
    ipAddress: clientAddress(request.headers),
    time: formatAlertTime(at, locale),
  } : {};

  after(async () => {
    try {
      const user = await db().user.findUnique({ where: { id: userId }, select: { email: true, displayName: true } });
      if (!user) return;
      const name = user.displayName ?? user.email.split("@")[0];
      const id = await sendEmail({ template, to: to ?? user.email, locale, idempotencyKey, variables: { name, ...extra } });
      console.info("notify-flow submitted", template, id);
    } catch (error) {
      await recordError(error, `notify:${template}`);
    }
  });
}
