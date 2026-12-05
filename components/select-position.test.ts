import assert from "node:assert/strict";
import test from "node:test";
import { selectPosition } from "./select-position.ts";

test("keeps the list within the visible viewport when the keyboard is open", () => {
  const viewport = { top: 100, bottom: 400, width: 375 };
  const position = selectPosition({ top: 380, bottom: 420, left: 20, width: 300 }, viewport);
  assert.equal(position.top, 374);
  assert.equal(position.maxHeight, 262);
  const outside = selectPosition({ top: 50, bottom: 90, left: 20, width: 300 }, viewport);
  assert.equal(outside.top, 112);
  assert.equal(outside.maxHeight, 276);
});

test("uses the visible area when the trigger spans a keyboard-reduced viewport", () => {
  // Before the browser finishes scrolling, neither side of the trigger has room.
  const viewport = { top: 300, bottom: 380, width: 375 };
  const position = selectPosition({ top: 300, bottom: 380, left: 20, width: 300 }, viewport);
  assert.equal(position.top, 312);
  assert.equal(position.maxHeight, 56);
});
