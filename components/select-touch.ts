/** A touch remains a tap until the browser cancels the pointer. */
export function isTouchTap(start: { id: number } | null, pointerId: number): boolean {
  return start !== null && start.id === pointerId;
}
