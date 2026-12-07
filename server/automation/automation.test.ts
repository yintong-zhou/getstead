import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../cash-flow/errors.ts";
import { readEntry } from "./entry.ts";
import { bearerDigest, tokenUserAllowed } from "./tokens.ts";

const token = "A".repeat(43);
const accountId = "11111111-1111-4111-8111-111111111111";

test("only a well-formed gst_ bearer header yields a digest", () => {
  assert.ok(bearerDigest(`Bearer gst_${token}`));
  assert.ok(bearerDigest(` Bearer gst_${token} `));
  for (const header of [null, "", token, `gst_${token}`, `Bearer ${token}`, `Basic gst_${token}`, `Bearer gst_${token}x`, `Bearer gst_${"A".repeat(42)}!`]) {
    assert.equal(bearerDigest(header), null, String(header));
  }
});

test("tokens act only for enabled user accounts without a temporary password", () => {
  const user = { role: "USER", mustChangePassword: false, disabledAt: null };
  assert.equal(tokenUserAllowed(user), true);
  assert.equal(tokenUserAllowed({ ...user, role: "ADMIN" }), false);
  assert.equal(tokenUserAllowed({ ...user, mustChangePassword: true }), false);
  assert.equal(tokenUserAllowed({ ...user, disabledAt: new Date() }), false);
});

test("entries read amounts as exact cents and treat empty Shortcut fields as absent", () => {
  assert.deepEqual(readEntry({ accountId, amount: "12,50", description: " Caffè ", categoryId: "", date: "", type: null }, "2026-12-05"), {
    accountId, bookingDate: "2026-12-05", description: "Caffè", categoryId: undefined, cents: 1_250, type: undefined,
  });
  assert.equal(readEntry({ accountId, amount: 0.1, description: "x" }).cents, 10);
  assert.equal(readEntry({ accountId, amount: "10 + 2.5", description: "x" }).cents, 1_250);
  const income = readEntry({ accountId, amount: "1500", description: "Salary", type: "income", date: "2026-11-27" });
  assert.equal(income.type, "income");
  assert.equal(income.bookingDate, "2026-11-27");
});

test("entries reject bad amounts and unknown fields", () => {
  const field = (input: Record<string, unknown>) => {
    try {
      readEntry(input);
    } catch (error) {
      return error instanceof ApiError ? error.field : "other";
    }
    return null;
  };
  assert.equal(field({ accountId, amount: "0", description: "x" }), "amount");
  assert.equal(field({ accountId, amount: "-5", description: "x" }), "amount");
  assert.equal(field({ accountId, amount: "1,234", description: "x" }), "amount");
  assert.equal(field({ accountId, amount: "abc", description: "x" }), "amount");
  assert.equal(field({ accountId, amount: "5", description: "x", type: "transfer" }), "type");
  assert.equal(field({ accountId, amount: "5", description: "x", rememberPhrase: "x" }), "rememberPhrase");
  assert.equal(field({ amount: "5", description: "x" }), "accountId");
});
