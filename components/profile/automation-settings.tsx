"use client";

import { useState, type FormEvent } from "react";
import type { Locale } from "@/server/locale";
import type { TokenDto } from "@/server/automation/tokens";
import { call } from "../cash-flow/api";
import { NoticeLine, useAction } from "../cash-flow/use-action";
import { useConfirm } from "../confirm-dialog";
import { profileCopy } from "./copy";

export function AutomationSettings({ locale, tokens, accounts, origin }: {
  locale: Locale; tokens: TokenDto[]; accounts: Record<string, string>; origin: string;
}) {
  const copy = profileCopy[locale];
  const text = copy.automation;
  const [created, setCreated] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const request = useAction(locale, (result) => copy.errors[result.error] ?? copy.errors.generic);
  const { confirm, dialog } = useConfirm(copy.cancel);
  const date = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(locale) : text.never;

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const result = await request.run(() => call<{ token: string }>("POST", "/automation-tokens", {
      label: data.get("label"), currentPassword: data.get("currentPassword"),
    }));
    if (result) {
      form.reset();
      setCopyStatus("idle");
      setCreated(result.data.token);
    }
  }

  async function revoke(token: TokenDto) {
    if (!await confirm(text.confirmRevoke(token.label), text.revoke, true)) return;
    await request.run(() => call("DELETE", `/automation-tokens/${token.id}`), text.revoked);
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(created ?? "");
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  return <section className="card profile-card" aria-labelledby="automation-title">
    <h2 id="automation-title">{text.title}</h2>
    <p className="profile-hint">{text.hint}</p>
    {tokens.length === 0 ? <p className="profile-hint">{text.none}</p> : <ul className="automation-tokens">
      {tokens.map((token) => <li key={token.id}>
        <span><strong>{token.label}</strong> · {text.created} {date(token.createdAt)} · {text.lastUsed} {date(token.lastUsedAt)}</span>
        <button type="button" className="button button-quiet" disabled={request.pending} onClick={() => void revoke(token)}>{text.revoke}</button>
      </li>)}
    </ul>}
    {created ? <div className="automation-created">
      <p className="profile-hint">{text.once}</p>
      <code className="automation-token">{created}</code>
      <div className="profile-languages">
        <button type="button" className="button" onClick={copyToken}>{text.copy}</button>
        <button type="button" className="button button-quiet" onClick={() => setCreated(null)}>{text.done}</button>
      </div>
      <span className="profile-hint" role="status">{copyStatus === "copied" ? text.copied : copyStatus === "failed" ? text.copyFailed : ""}</span>
    </div> : <form method="post" onSubmit={create}>
      <div className="form-field">
        <label htmlFor="automation-label">{text.label}</label>
        <input className="field" id="automation-label" name="label" type="text" maxLength={40} required aria-describedby="automation-label-hint" />
        <p className="profile-hint" id="automation-label-hint">{text.labelHint}</p>
      </div>
      <div className="form-field">
        <label htmlFor="automation-password">{copy.currentPassword}</label>
        <input className="field" id="automation-password" name="currentPassword" type="password" autoComplete="current-password" required />
      </div>
      <button className="button" disabled={request.pending}>{request.pending ? text.creating : text.create}</button>
    </form>}
    <details className="profile-hint automation-howto">
      <summary>{text.guideTitle}</summary>
      <h3>{text.quickTitle}</h3>
      <ol>{text.quickSteps.map((step) => <li key={step}>{step}</li>)}</ol>
      <p>{text.accountIds}</p>
      {Object.keys(accounts).length === 0 ? <p>{text.noAccounts}</p> : <ul>
        {Object.entries(accounts).map(([name, id]) => <li key={id}>{name}: <code>{id}</code></li>)}
      </ul>}
      <h3>{text.fullTitle}</h3>
      <ol>{text.fullSteps.map((step) => <li key={step}>{step}</li>)}</ol>
      <h3>{text.addresses}</h3>
      <p>{text.howTo}</p>
      <p>{text.catalog} <code>{origin}/api/automation/catalog</code></p>
      <p>{text.entry} <code>{origin}/api/automation/movements</code></p>
      <p>{text.limits}</p>
      <p>{text.duplicates}</p>
    </details>
    <NoticeLine notice={request.notice} />
    {dialog}
  </section>;
}
