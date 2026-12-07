"use client";

import { useState } from "react";
import type { Locale } from "@/server/locale";
import { dashboardCopy } from "./dashboard-copy";

/**
 * Keeps a list that grows over time short: the first `limit` items, plus a toggle for the rest.
 * Lists that can reach hundreds of rows get their own paginated page instead (see the API request log).
 */
export function useCappedList<T>(locale: Locale, items: T[], limit = 6) {
  const [open, setOpen] = useState(false);
  const text = dashboardCopy[locale];
  const shown = open ? items : items.slice(0, limit);
  const toggle = items.length > limit
    ? <button type="button" className="button button-quiet capped-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? text.showFewer : text.showAll(items.length)}
    </button>
    : null;
  return { shown, toggle };
}
