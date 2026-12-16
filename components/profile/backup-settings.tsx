"use client";

import { useState, type FormEvent } from "react";
import { decryptBackup, MAX_BACKUP_BYTES, MAX_ENCRYPTED_BYTES } from "@/lib/backup-crypto";
import type { Locale } from "@/server/locale";
import { call, type ApiResult } from "../cash-flow/api";
import { NoticeLine, useAction } from "../cash-flow/use-action";
import { profileCopy } from "./copy";

type Counts = { accounts: number; movements: number; instruments: number; properties: number };

async function download(currentPassword: string, passphrase: string): Promise<ApiResult<void>> {
  try {
    const response = await fetch("/api/backup/export", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, passphrase }), cache: "no-store",
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      return { ok: false, status: response.status, error: failure.error ?? "generic" };
    }
    if (response.headers.get("content-type") !== "application/octet-stream") {
      return { ok: false, status: 0, error: "generic" };
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = response.headers.get("content-disposition")?.match(/getstead-backup-[\d-]+\.stead/)?.[0] ?? "getstead-backup.stead";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, status: 0, error: "network" };
  }
}

async function upload(file: File, passphrase: string | null): Promise<ApiResult<Counts>> {
  if (file.size > (passphrase === null ? MAX_BACKUP_BYTES : MAX_ENCRYPTED_BYTES)) {
    return { ok: false, status: 413, error: "backup_too_large" };
  }
  try {
    const json = passphrase === null ? file : await decryptBackup(await file.arrayBuffer(), passphrase);
    return call<Counts>("POST", "/backup", new Blob([json], { type: "application/json" }), "/api");
  } catch {
    return { ok: false, status: 0, error: "backup_unlock" };
  }
}

export function BackupSettings({ locale }: { locale: Locale }) {
  const copy = profileCopy[locale];
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const request = useAction(locale, (result) => copy.errors[result.error] ?? copy.errors.generic);
  const encrypted = file?.name.toLowerCase().endsWith(".stead");

  function reset() {
    setFile(null);
    setInputKey((key) => key + 1);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = String(fields.get("currentPassword"));
    const phrase = String(fields.get("passphrase"));
    if (phrase !== fields.get("confirm")) return request.setNotice({ kind: "error", text: copy.backup.mismatch });
    if (phrase === password || [...phrase.trim()].length < 15 || new TextEncoder().encode(phrase).length > 512) {
      return request.setNotice({ kind: "error", text: copy.errors.backup_passphrase });
    }
    if (await request.run(() => download(password, phrase))) form.reset();
  }

  async function restore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    const phrase = encrypted ? String(new FormData(event.currentTarget).get("unlock")) : null;
    const result = await request.run(() => upload(file, phrase),
      (counts) => ({ kind: "ok", text: copy.backup.imported(counts) }));
    if (result) reset();
  }

  return <section className="card profile-card" aria-labelledby="profile-backup-title">
    <h2 id="profile-backup-title">{copy.backup.title}</h2>
    <p className="profile-hint">{copy.backup.exportHint}</p>
    <form method="post" onSubmit={save}>
      <label className="form-field">{copy.currentPassword}
        <input className="field" type="password" autoComplete="current-password" name="currentPassword" required />
      </label>
      <label className="form-field">{copy.backup.phrase}
        <input className="field" type="password" autoComplete="new-password" name="passphrase" minLength={15} required />
      </label>
      <label className="form-field">{copy.backup.repeat}
        <input className="field" type="password" autoComplete="new-password" name="confirm" required />
      </label>
      <button className="button" disabled={request.pending}>{copy.backup.export}</button>
    </form>
    <div className="backup-file-field">
      <a className="button button-quiet" href="/getstead-unlock.html" download>{copy.backup.offline}</a>
      <p className="profile-hint">{copy.backup.offlineHint}</p>
    </div>
    <div className="form-field backup-file-field">
      <label htmlFor="backup-file">{copy.backup.importLabel}</label>
      <input key={inputKey} className="field" id="backup-file" type="file" accept="application/json,.json,.stead"
        disabled={request.pending} aria-describedby="backup-file-hint"
        onChange={(event) => { request.setNotice(null); setFile(event.currentTarget.files?.[0] ?? null); }} />
      <p className="profile-hint" id="backup-file-hint">{copy.backup.importHint}</p>
    </div>
    {file && <form method="post" onSubmit={restore} key={file.name}>
      {encrypted && <label className="form-field">{copy.backup.phrase}
        <input className="field" type="password" name="unlock" autoComplete="off" required />
      </label>}
      <p className="profile-hint backup-confirm">{copy.backup.confirm(file.name)}</p>
      <div className="profile-languages">
        <button className="button" disabled={request.pending}>{copy.backup.import}</button>
        <button type="button" className="button button-quiet" disabled={request.pending} onClick={reset}>{copy.cancel}</button>
      </div>
    </form>}
    <NoticeLine notice={request.notice} />
  </section>;
}
