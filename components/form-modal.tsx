"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Modal shell for an "add" form: opened from a button, closed by Esc, a click outside or the cancel button. */
export function FormModal({ title, titleId, cancelLabel, onClose, children }: {
  title: string; titleId: string; cancelLabel: string; onClose: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className="confirm-dialog account-dialog" aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="card-head">
      <h2 id={titleId}>{title}</h2>
      <button className="button button-quiet" type="button" onClick={onClose}>{cancelLabel}</button>
    </div>
    {children}
  </dialog>;
}
