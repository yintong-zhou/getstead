import type { CSSProperties } from "react";

/** Test the layout viewport for document scrolling, independently of keyboard resizing. */
export function triggerInLayoutViewport(rect: { top: number; bottom: number; left: number; right: number }, width: number, height: number): boolean {
  return rect.bottom > 0 && rect.top < height && rect.right > 0 && rect.left < width;
}

/** Position the popup within the visible viewport, even while the trigger is scrolling into view. */
export function selectPosition(rect: { top: number; bottom: number; left: number; width: number }, viewport: { top: number; bottom: number; width: number }): CSSProperties {
  const top = viewport.top + 12;
  const bottom = Math.max(top, viewport.bottom - 12);
  const below = Math.max(0, bottom - Math.max(top, rect.bottom + 6));
  const above = Math.max(0, Math.min(bottom, rect.top - 6) - top);
  const upward = below < 280 && above > below;
  const available = upward ? above : below;
  const width = Math.min(rect.width, Math.max(0, viewport.width - 24));
  // Keep the search field visible when the viewport is too short for a full option.
  // In that case drop the margins and padding to use the larger remaining side.
  const triggerVisible = rect.bottom > viewport.top && rect.top < viewport.bottom;
  if (available < 60 && triggerVisible) {
    const roomAbove = Math.max(0, Math.min(viewport.bottom, rect.top) - viewport.top);
    const roomBelow = Math.max(0, viewport.bottom - Math.max(viewport.top, rect.bottom));
    const useAbove = roomAbove > roomBelow;
    return {
      position: "fixed", width,
      left: Math.max(12, Math.min(rect.left, viewport.width - width - 12)),
      top: useAbove ? rect.top : rect.bottom,
      ...(useAbove ? { transform: "translateY(-100%)" } : {}),
      maxHeight: Math.min(280, useAbove ? roomAbove : roomBelow),
      padding: 0,
    };
  }
  const fallback = available < 60;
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
