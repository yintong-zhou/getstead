import type { CSSProperties } from "react";

/** Position the popup within the visible viewport, even while the trigger is scrolling into view. */
export function selectPosition(rect: { top: number; bottom: number; left: number; width: number }, viewport: { top: number; bottom: number; width: number }): CSSProperties {
  const top = viewport.top + 12;
  const bottom = Math.max(top, viewport.bottom - 12);
  const below = Math.max(0, bottom - Math.max(top, rect.bottom + 6));
  const above = Math.max(0, Math.min(bottom, rect.top - 6) - top);
  const upward = below < 280 && above > below;
  const available = upward ? above : below;
  const width = Math.min(rect.width, Math.max(0, viewport.width - 24));
  // If the trigger is temporarily outside the viewport, use the visible area until scrolling settles.
  const triggerVisible = rect.top >= top && rect.bottom <= bottom;
  const fallback = available === 0 || (available < 48 && !triggerVisible);
  return {
    position: "fixed", width,
    left: Math.max(12, Math.min(rect.left, viewport.width - width - 12)),
    top: fallback ? top : upward ? Math.min(bottom, rect.top - 6) : Math.max(top, rect.bottom + 6),
    ...(upward && !fallback ? { transform: "translateY(-100%)" } : {}),
    maxHeight: Math.min(280, fallback ? bottom - top : available),
  };
}

/** Ignore hidden or non-fixed navigation when constraining the popup. */
export function navigationBottom(bottom: number, bars: { fixed: boolean; visible: boolean; top: number }[]): number {
  return bars.reduce((limit, bar) => bar.fixed && bar.visible ? Math.min(limit, bar.top - 8) : limit, bottom);
}
