"use client";

import type { Locale } from "@/server/locale";
import { call } from "../cash-flow/api";
import { NoticeLine, useAction } from "../cash-flow/use-action";
import { useConfirm } from "../confirm-dialog";
import { apiCopy } from "./api-copy";
import { profileCopy } from "./copy";
import "./api.css";

/** The API switch, in Settings and on the API page. Turning it off asks first; the page then redirects to Settings. */
export function ApiSwitch({ locale, enabled, className = "" }: { locale: Locale; enabled: boolean; className?: string }) {
  const text = apiCopy[locale];
  const copy = profileCopy[locale];
  const action = useAction(locale, (result) => copy.errors[result.error] ?? copy.errors.generic);
  const { confirm, dialog } = useConfirm(copy.cancel);

  async function toggle() {
    if (enabled && !await confirm(text.confirmOff, text.turnOff, true)) return;
    await action.run(() => call("PATCH", "/automation-api", { enabled: !enabled }), enabled ? text.turnedOff : text.turnedOn);
  }

  return <>
    <button className={`button archived-filter api-switch ${className}`} type="button" role="switch"
      aria-checked={enabled} disabled={action.pending} onClick={() => void toggle()}>
      <span>{text.switchLabel}</span>
      <span className="archived-filter-track" aria-hidden="true" />
    </button>
    <NoticeLine notice={action.notice} />
    {dialog}
  </>;
}
