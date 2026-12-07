"use client";

import { useEffect, useState } from "react";

/** A value to paste into a Shortcut: shown in full, copied with one tap, with a spoken confirmation. */
export function CopyValue({ label, value, copy, copied, failed }: {
  label?: string; value: string; copy: string; copied: string; failed: string;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (status !== "copied") return;
    const timer = setTimeout(() => setStatus("idle"), 2_000);
    return () => clearTimeout(timer);
  }, [status]);

  async function write() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return <div className="copy-value">
    {label && <span className="copy-value-label">{label}</span>}
    <code className="copy-value-code">{value}</code>
    <button type="button" className="button button-quiet copy-value-button" onClick={() => void write()}
      aria-label={label ? `${copy}: ${label}` : `${copy}: ${value}`}>
      {status === "copied" ? copied : copy}
    </button>
    <span className="visually-hidden" role="status">{status === "copied" ? copied : status === "failed" ? failed : ""}</span>
  </div>;
}
