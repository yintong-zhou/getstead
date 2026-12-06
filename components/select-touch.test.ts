import assert from "node:assert/strict";
import test from "node:test";
import { isTouchTap } from "./select-touch.ts";

test("accepts a stationary touch when the field moves during page settling", () => {
  const start = { id: 1, x: 50, y: 120 };
  const pointer = { id: 1, x: 51, y: 121 };
  assert.equal(isTouchTap(start, pointer, { left: 20, right: 320, top: 40, bottom: 84 }), true);
});

test("rejects a drag released outside despite implicit capture", () => {
  const rect = { left: 20, right: 320, top: 100, bottom: 144 };
  const start = { id: 1, x: 50, y: 120 };
  assert.equal(isTouchTap(start, { id: 1, x: 50, y: 200 }, rect), false);
  assert.equal(isTouchTap(start, { id: 1, x: 65, y: 120 }, rect), true);
  assert.equal(isTouchTap(null, { id: 1, x: 50, y: 120 }, rect), false);
  assert.equal(isTouchTap(start, { id: 2, x: 50, y: 120 }, rect), false);
});
