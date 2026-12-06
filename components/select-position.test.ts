import assert from "node:assert/strict";
import test from "node:test";
import { navigationBottom, selectPosition, triggerInLayoutViewport } from "./select-position.ts";

test("detects a field scrolled out of the layout viewport", () => {
  assert.equal(triggerInLayoutViewport({ top: 100, bottom: 144, left: 20, right: 320 }, 375, 800), true);
  assert.equal(triggerInLayoutViewport({ top: -44, bottom: 0, left: 20, right: 320 }, 375, 800), false);
  assert.equal(triggerInLayoutViewport({ top: 800, bottom: 844, left: 20, right: 320 }, 375, 800), false);
  assert.equal(triggerInLayoutViewport({ top: 799, bottom: 843, left: 20, right: 320 }, 375, 800), true);
});

test("keeps the list within the visible viewport when the keyboard is open", () => {
  const viewport = { top: 100, bottom: 400, width: 375 };
  const position = selectPosition({ top: 380, bottom: 420, left: 20, width: 300 }, viewport);
  assert.equal(position.top, 374);
  assert.equal(position.maxHeight, 262);
  const outside = selectPosition({ top: 50, bottom: 90, left: 20, width: 300 }, viewport);
  assert.equal(outside.top, 112);
  assert.equal(outside.maxHeight, 276);
});

test("does not cover a trigger that spans the viewport while scrolling settles", () => {
  const viewport = { top: 310, bottom: 370, width: 375 };
  const position = selectPosition({ top: 300, bottom: 380, left: 20, width: 300 }, viewport);
  assert.equal(position.top, 380);
  assert.equal(position.maxHeight, 0);
});

test("ignores hidden desktop navigation and respects the visible mobile bar", () => {
  const bottom = navigationBottom(788, [
    { fixed: true, visible: false, top: 0 },
    { fixed: true, visible: true, top: 720 },
  ]);
  assert.equal(bottom, 712);
  const position = selectPosition({ top: 300, bottom: 340, left: 20, width: 300 }, { top: 0, bottom: bottom + 12, width: 375 });
  assert.equal(position.maxHeight, 280);
});

test("keeps a short popup above visible mobile navigation", () => {
  const limitBottom = navigationBottom(160, [
    { fixed: true, visible: false, top: 0 },
    { fixed: true, visible: true, top: 140 },
  ]);
  const position = selectPosition({ top: 30, bottom: 74, left: 20, width: 300 }, { top: 0, bottom: 160, limitBottom, width: 375 });
  assert.equal(position.top, 74);
  assert.equal(position.maxHeight, 58);
  assert.equal(Number(position.top) + Number(position.maxHeight), 132);
});
test("keeps a visible search field unobscured in a short viewport", () => {
  const position = selectPosition({ top: 78, bottom: 122, left: 20, width: 300 }, { top: 0, bottom: 198, width: 375 });
  assert.equal(position.top, 72);
  assert.equal(position.transform, "translateY(-100%)");
  assert.equal(position.maxHeight, 60);
});

test("keeps the field unobscured when only one pixel remains after margins", () => {
  const position = selectPosition({ top: 19, bottom: 63, left: 20, width: 300 }, { top: 0, bottom: 82, width: 375 });
  assert.equal(position.top, 63);
  assert.equal(position.maxHeight, 19);
  assert.equal(position.padding, 0);
});

test("uses the space below a partially visible field without covering it", () => {
  const position = selectPosition({ top: -4, bottom: 40, left: 20, width: 300 }, { top: 0, bottom: 100, width: 375 });
  assert.equal(position.top, 40);
  assert.equal(position.maxHeight, 60);
  assert.equal(position.padding, 0);
});

test("removes margins when no space remains around a visible field", () => {
  const position = selectPosition({ top: 318, bottom: 362, left: 20, width: 300 }, { top: 300, bottom: 380, width: 375 });
  assert.equal(position.top, 362);
  assert.equal(position.maxHeight, 18);
});
