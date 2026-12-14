import assert from "node:assert/strict";
import test from "node:test";
import { billYears } from "./bill-history.ts";

test("bills sum by period-end year and type, with empty years kept", () => {
  const rows = billYears([
    { type: "ELECTRICITY", periodEnd: "2023-12-31", totalCents: 10_010 },
    { type: "ELECTRICITY", periodEnd: "2023-02-28", totalCents: 20 },
    { type: "GAS", periodEnd: "2025-01-31", totalCents: 5_000 },
  ], 2025);
  assert.deepEqual(rows, [
    { year: 2023, ELECTRICITY: 10_030, GAS: 0, INTERNET: 0, total: 10_030 },
    { year: 2024, ELECTRICITY: 0, GAS: 0, INTERNET: 0, total: 0 },
    { year: 2025, ELECTRICITY: 0, GAS: 5_000, INTERNET: 0, total: 5_000 },
  ]);
  assert.equal(billYears([], 2025).length, 0);
});
