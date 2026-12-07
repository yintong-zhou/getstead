"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Locale } from "@/server/locale";
import type { TokenDto } from "@/server/automation/tokens";
import { call } from "../cash-flow/api";
import { NoticeLine, useAction } from "../cash-flow/use-action";
import { useConfirm } from "../confirm-dialog";
import { CopyValue } from "./copy-value";
import { profileCopy } from "./copy";

export function AutomationSettings({ locale, tokens }: { locale: Locale; tokens: TokenDto[] }) {
  const copy = profileCopy[locale];
  const text = copy.automation;
  const [created, setCreated] = useState<string | null>(null);
  const request = useAction(locale, (result) => copy.errors[result.error] ?? copy.errors.generic);
  const { confirm, dialog } = useConfirm(copy.cancel);
  const date = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(locale) : text.never;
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
      setCreated(result.data.token);
    }
  }

  async function revoke(token: TokenDto) {
    if (!await confirm(text.confirmRevoke(token.label), text.revoke, true)) return;
    await request.run(() => call("DELETE", `/automation-tokens/${token.id}`), text.revoked);
  }

  return <section className="card profile-card" aria-labelledby="automation-title">
    <h2 id="automation-title">{text.title}</h2>
    <p className="profile-hint">{text.hint}</p>
    {tokens.length === 0 ? <p className="profile-hint">{text.none}</p> : <ul className="automation-tokens">
      {tokens.map((token) => <li key={token.id}>
        <span><strong>{token.label}</strong> · {text.created} {date(token.createdAt)} · {text.lastUsed} {date(token.lastUsedAt)} · {
          !token.expiresAt ? text.noExpiry : `${new Date(token.expiresAt) <= new Date() ? text.expired : text.expires} ${date(token.expiresAt)}`
        }</span>
        <button type="button" className="button button-quiet" disabled={request.pending} onClick={() => void revoke(token)}>{text.revoke}</button>
      </li>)}
    </ul>}
    {created ? <div className="automation-created">
      <p className="profile-hint">{text.once}</p>
      <div className="guide-values">
        <CopyValue label={text.tokenForShortcut} value={`Bearer ${created}`} {...labels} />
        <CopyValue label={text.tokenOnly} value={created} {...labels} />
      </div>
      <p className="profile-hint">{text.headerHint}</p>
      <div className="profile-languages">
        <button type="button" className="button button-quiet" onClick={() => setCreated(null)}>{text.done}</button>
      </div>
    </div> : <form method="post" onSubmit={create}>
      <div className="form-field">
        <label htmlFor="automation-label">{text.label}</label>
        <input className="field" id="automation-label" name="label" type="text" maxLength={40} required aria-describedby="automation-label-hint" />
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
      <button className="button" disabled={request.pending}>{request.pending ? text.creating : text.create}</button>
    </form>}
    {/* While the token is on screen, the guide opens in a new tab so the token stays here to copy. */}
    <Link className="button button-quiet automation-guide-link" href={`/${locale}/profile/settings/automation`}
      {...created ? { target: "_blank", rel: "noopener" } : {}}>{text.openGuide}</Link>
    <NoticeLine notice={request.notice} />
    {dialog}
  </section>;
}
