"use client";

import { useState } from "react";
import { CopyValue } from "./copy-value";

/** Pick an account by name and copy its id; the first account is preselected so a single account needs no choice. */
export function AccountPicker({ accounts, label, labels }: {
  accounts: Record<string, string>; label: string; labels: { copy: string; copied: string; failed: string };
}) {
  const entries = Object.entries(accounts);
  const [id, setId] = useState(entries[0]?.[1] ?? "");
  return <div className="form-field guide-values">
    <label htmlFor="guide-account">{label}</label>
    <select className="field" id="guide-account" value={id} onChange={(event) => setId(event.target.value)}>
      {entries.map(([name, value]) => <option key={value} value={value}>{name}</option>)}
    </select>
    <CopyValue label="accountId" value={id} {...labels} />
  </div>;
}
