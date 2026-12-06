/** A touch remains a tap unless the browser cancels it or its container scrolls. */
export function isTouchTap(start: { id: number; scrolled: boolean } | null, pointerId: number): boolean {
  return start !== null && start.id === pointerId && !start.scrolled;
}
