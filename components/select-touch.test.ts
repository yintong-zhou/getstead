import assert from "node:assert/strict";
import test from "node:test";
import { isTouchTap } from "./select-touch.ts";

test("accepts a touch without scrolling regardless of finger movement", () => {
  assert.equal(isTouchTap({ id: 1, scrolled: false }, 1), true);
});

test("rejects scrolling, cancelled touches and unrelated pointers", () => {
  assert.equal(isTouchTap({ id: 1, scrolled: true }, 1), false);
  assert.equal(isTouchTap(null, 1), false);
  assert.equal(isTouchTap({ id: 1, scrolled: false }, 2), false);
});
