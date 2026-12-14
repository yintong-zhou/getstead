import assert from "node:assert/strict";
import test from "node:test";
import { editableEuros } from "../money.ts";
import { statementAmounts, statementPeriod } from "./statement-draft.ts";

test("the suggested period is adjacent and the same length across leap years", () => {
  const today = "2024-03-01";
  assert.deepEqual(statementPeriod("2023-10", "2024-02", today), {
    dates: { periodStart: "2023-10-01", periodEnd: "2024-02-29" },
    previous: { start: "2023-05", end: "2023-09" },
  });
  assert.equal(statementPeriod("2000-01", "2000-12", today)?.previous, null);
  assert.equal(statementPeriod("2024-01", "2024-03", today), null);
  assert.equal(statementPeriod("", "2024-01", today), null);
});

test("reconcile against the entered total before adding a debit or subtracting a credit", () => {
  assert.deepEqual(statementAmounts("1200", "debit", "100", { a: "650,01", b: "549.99", c: "" }), {
    totalCents: 120000, adjustmentCents: 10000, remainder: 0,
    items: [{ categoryId: "a", amountCents: 65001 }, { categoryId: "b", amountCents: 54999 }],
  });
  const credit = statementAmounts("10", "credit", "0,05", { a: "10.01" });
  assert.equal(credit.adjustmentCents, -5);
  assert.equal(credit.remainder, -1);
  for (const locale of ["en", "it"] as const) {
    const displayed = editableEuros(-10005, locale);
    assert.equal(statementAmounts("1200", "credit", displayed, {}).adjustmentCents, -10005);
  }
  assert.equal(statementAmounts("10", "none", "3", {}).adjustmentCents, 0);
  assert.equal(statementAmounts("10", "debit", "", {}).adjustmentCents, null);
  assert.equal(statementAmounts("10", "none", "", { a: "0.001" }).items, null);
});
