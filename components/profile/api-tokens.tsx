"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useCappedList } from "../capped-list";
import type { Quota, TokenDto } from "@/server/automation/tokens";
import { localeTags, type Locale } from "@/server/locale";
import { duration, ease } from "@/lib/motion";
import { call } from "../cash-flow/api";
import { NoticeLine, useAction } from "../cash-flow/use-action";
import { useConfirm } from "../confirm-dialog";
import { apiCopy } from "./api-copy";
import { CopyValue } from "./copy-value";
import { profileCopy } from "./copy";

type Status = "active" | "suspended" | "expired";
const statusOf = (token: TokenDto, now: number): Status =>
  token.suspendedAt ? "suspended" : token.expiresAt && Date.parse(token.expiresAt) <= now ? "expired" : "active";
/** Tokens listed before "Show all": the card stays short; a user has ten at most. */
const BADGE: Record<Status, string> = { active: "badge-green", suspended: "badge-amber", expired: "badge-red" };

/** Requests used in the current 15-minute window. The fill grows with scaleX, so only transform animates. */
function QuotaMeter({ label, quota, locale }: { label: string; quota: Quota; locale: Locale }) {
  const text = apiCopy[locale];
  const time = quota.resetsAt && new Intl.DateTimeFormat(localeTags[locale], { timeStyle: "short", timeZone: "Europe/Rome" }).format(new Date(quota.resetsAt));
  const share = Math.min(quota.used / quota.max, 1);
  return <div className="api-quota">
    <div className="api-quota-text">
      <span>{label}</span>
      <span className="amount">{quota.used}/{quota.max}</span>
    </div>
    <div className="api-quota-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={quota.max} aria-valuenow={quota.used}
      aria-valuetext={`${quota.used}/${quota.max}${time ? `, ${text.quotaResets(time)}` : ""}`}>
      <motion.span className="api-quota-fill" data-full={share >= 1 || undefined}
        initial={{ scaleX: 0 }} animate={{ scaleX: share }} transition={{ duration: duration.enter, ease }} />
    </div>
    <span className="api-quota-note">{time ? text.quotaResets(time) : text.quotaIdle}</span>
  </div>;
}

export function ApiTokens({ locale, tokens, requests }: { locale: Locale; tokens: TokenDto[]; requests: Record<string, number> }) {
  const copy = profileCopy[locale];
  const text = copy.automation;
  const api = apiCopy[locale];
  const [created, setCreated] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useCappedList(locale, tokens, 4);
  const request = useAction(locale, (result) => result.error === "not_found" ? api.tokenGone : copy.errors[result.error] ?? copy.errors.generic);
  const { confirm, dialog } = useConfirm(copy.cancel);
  // Read once on mount (a render must stay pure); expiry is a date, so minutes of drift don't matter.
  const [now] = useState(() => Date.now());
  const date = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(localeTags[locale]) : text.never;
  const labels = { copy: text.copy, copied: text.copiedShort, failed: text.copyFailed };

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const days = data.get("expiresInDays");
    const result = await request.run(() => call<{ token: string }>("POST", "/automation-tokens", {
      label: data.get("label"), currentPassword: data.get("currentPassword"), ...days ? { expiresInDays: Number(days) } : {},
    }));
    if (result) {
      form.reset();
      setCreating(false);
      setCreated(result.data.token);
    }
  }

  async function revoke(token: TokenDto) {
    if (!await confirm(text.confirmRevoke(token.label), text.revoke, true)) return;
    await request.run(() => call("DELETE", `/automation-tokens/${token.id}`), text.revoked);
  }

  const suspend = (token: TokenDto, suspended: boolean) =>
    request.run(() => call("PATCH", `/automation-tokens/${token.id}`, { suspended }), suspended ? api.suspendedDone : api.resumedDone);

  return <section className="card api-tokens" aria-labelledby="api-tokens-title">
    <div className="card-head">
      <h2 id="api-tokens-title">{api.tokensTitle}</h2>
      {!created && !creating && <button type="button" className="button button-quiet" onClick={() => setCreating(true)}>{api.newToken}</button>}
    </div>
    <p className="profile-hint">{api.tokensHint}</p>

    <AnimatePresence initial={false} mode="wait">
      {created ? <motion.div key="created" className="automation-created api-panel"
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: duration.base, ease }}>
        <p className="profile-hint">{text.once}</p>
        <div className="guide-values">
          <CopyValue label={text.tokenForShortcut} value={`Bearer ${created}`} {...labels} />
          <CopyValue label={text.tokenOnly} value={created} {...labels} />
        </div>
        <p className="profile-hint">{text.headerHint}</p>
        <div className="profile-languages">
          <button type="button" className="button" onClick={() => setCreated(null)}>{text.done}</button>
          {/* While the token is on screen, the guide opens in a new tab so the token stays here to copy. */}
          <Link className="button button-quiet" href={`/${locale}/profile/settings/automation`} target="_blank" rel="noopener">{text.openGuide}</Link>
        </div>
      </motion.div> : creating ? <motion.form key="form" method="post" onSubmit={create} className="api-panel"
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: duration.base, ease }}>
        <div className="form-field">
          <label htmlFor="automation-label">{text.label}</label>
          <input className="field" id="automation-label" name="label" type="text" maxLength={40} required autoFocus aria-describedby="automation-label-hint" />
          <p className="profile-hint" id="automation-label-hint">{text.labelHint}</p>
        </div>
        <div className="form-field">
          <label htmlFor="automation-expiry">{text.expiry}</label>
          <select className="field" id="automation-expiry" name="expiresInDays" defaultValue="" aria-describedby="automation-expiry-hint">
            {text.expiryOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <p className="profile-hint" id="automation-expiry-hint">{text.expiryHint}</p>
        </div>
        <div className="form-field">
          <label htmlFor="automation-password">{copy.currentPassword}</label>
          <input className="field" id="automation-password" name="currentPassword" type="password" autoComplete="current-password" required />
        </div>
        <div className="profile-languages">
          <button className="button" disabled={request.pending}>{request.pending ? text.creating : text.create}</button>
          <button type="button" className="button button-quiet" onClick={() => setCreating(false)}>{copy.cancel}</button>
        </div>
      </motion.form> : null}
    </AnimatePresence>

    {tokens.length === 0 ? <p className="profile-hint api-empty">{api.noTokens}</p> : <ul className="api-token-list">
      <AnimatePresence initial={false} mode="popLayout">
        {list.shown.map((token) => {
          const status = statusOf(token, now);
          return <motion.li key={token.id} layout className="api-token" data-status={status}
            exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: duration.base, ease }}>
            <div className="api-token-head">
              <strong>{token.label}</strong>
              <span className={`badge ${BADGE[status]}`}>{api[status]}</span>
            </div>
            <p className="api-token-meta">
              <span>{text.created} {date(token.createdAt)}</span>
              <span>{text.lastUsed} {date(token.lastUsedAt)}</span>
              <span>{!token.expiresAt ? text.noExpiry : `${status === "expired" ? text.expired : text.expires} ${date(token.expiresAt)}`}</span>
              <span>{api.requests(requests[token.id] ?? 0)}</span>
            </p>
            <div className="api-quotas">
              <QuotaMeter label={api.quotaMoves} quota={token.quota.moves} locale={locale} />
              <QuotaMeter label={api.quotaReads} quota={token.quota.reads} locale={locale} />
            </div>
            <div className="api-token-actions">
              <button type="button" className="button button-quiet" disabled={request.pending}
                onClick={() => void suspend(token, !token.suspendedAt)}>{token.suspendedAt ? api.resume : api.suspend}</button>
              <button type="button" className="button button-quiet api-danger" disabled={request.pending}
                onClick={() => void revoke(token)}>{text.revoke}</button>
            </div>
          </motion.li>;
        })}
      </AnimatePresence>
    </ul>}
    {list.toggle}
    <NoticeLine notice={request.notice} />
    {dialog}
  </section>;
}
