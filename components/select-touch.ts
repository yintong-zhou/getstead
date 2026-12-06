/** Ignore a drag ending outside the field, without confusing field movement with finger movement. */
export function isTouchTap(start: { id: number; x: number; y: number } | null, pointer: { id: number; x: number; y: number }, rect: { left: number; right: number; top: number; bottom: number }): boolean {
  if (!start || start.id !== pointer.id) return false;
  const moved = Math.hypot(pointer.x - start.x, pointer.y - start.y) > 10;
  const outside = pointer.x < rect.left || pointer.x > rect.right || pointer.y < rect.top || pointer.y > rect.bottom;
  return !(moved && outside);
}
