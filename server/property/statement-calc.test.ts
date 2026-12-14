import assert from "node:assert/strict";
import test from "node:test";
import { statementMetrics, statementMonths, validStatementPeriod } from "./statement-calc.ts";

const latest = { periodStart: "2023-07-01", periodEnd: "2024-06-30", totalCents: 120_000, adjustmentCents: 10_000 };
const previous = { periodStart: "2022-07-01", periodEnd: "2023-06-30", totalCents: 130_000, adjustmentCents: -10_000 };

test("statement costs include signed adjustments once and compare consecutive periods in integer cents", () => {
  assert.deepEqual(statementMetrics(latest, previous), { cents: 130_000, monthlyCents: 10_833, changeCents: 10_000, changeBps: 833 });
  assert.equal(statementMetrics(previous).monthlyCents, 10_000);
  assert.equal(statementMetrics({ ...latest, totalCents: 6, adjustmentCents: -12 }).monthlyCents, -1);
  assert.equal(statementMonths({ periodStart: "2024-02-01", periodEnd: "2024-02-29" }), 1);
  assert.equal(validStatementPeriod("2024-02-01", "2024-02-29", "2024-03-01"), true);
  assert.equal(validStatementPeriod("2024-02-01", "2024-02-29", "2024-02-29"), false);
});

test("omit misleading comparisons for gaps, different lengths and zero bases", () => {
  const gap = { ...previous, periodStart: "2022-06-01", periodEnd: "2023-05-31" };
  for (const other of [undefined, gap, { ...previous, periodStart: "2023-01-01" }]) {
    assert.equal(statementMetrics(latest, other).changeCents, null);
    assert.equal(statementMetrics(latest, other).changeBps, null);
  }
  const metrics = statementMetrics(latest, { ...previous, adjustmentCents: -130_000 });
  assert.equal(metrics.changeBps, null);
  assert.equal(metrics.changeCents, 130_000);
});
