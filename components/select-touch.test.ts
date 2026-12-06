import assert from "node:assert/strict";
import test from "node:test";
import { isTouchTap } from "./select-touch.ts";

test("accepts an active touch after page scrolling or finger movement", () => {
  assert.equal(isTouchTap({ id: 1 }, 1), true);
});

test("rejects cancelled touches and unrelated pointers", () => {
  assert.equal(isTouchTap(null, 1), false);
  assert.equal(isTouchTap({ id: 1 }, 2), false);
});
