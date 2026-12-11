import assert from "node:assert/strict";
import test from "node:test";
import {
  applicableLimit, counts, matchRule, monthFlow, normalizePhrase, spentByCategory, spreadRemaining, spreadShares, suggestFromHistory, summarize, varianceOf,
  type CalcMovement, type HistoryRow, type LimitRow,
} from "./calc.ts";

const move = (amountCents: number, categoryId: string | null, categoryKind: CalcMovement["categoryKind"], flags: Partial<CalcMovement> = {}): CalcMovement =>
  ({ amountCents, categoryId, categoryKind, voided: false, paired: false, ...flags });

test("income and net expenses follow the category kind and the sign", () => {
  const month = [
    move(250_000, "salary", "INCOME"),
    move(-12_000, "food", "EXPENSE"),
    move(-3_000, null, null), // uncategorised outflow is spending
    move(500, null, null), // uncategorised inflow is income
  ];
  assert.deepEqual(summarize(month), { incomeCents: 250_500, expenseCents: 15_000, netCents: 235_500 });
});

test("a refund reduces category spending and the cash-flow net expense, not income", () => {
  const month = [move(-10_000, "shoes", "EXPENSE"), move(4_000, "shoes", "EXPENSE")];
  assert.equal(spentByCategory(month).get("shoes"), 6_000);
  assert.deepEqual(summarize(month), { incomeCents: 0, expenseCents: 6_000, netCents: -6_000 });

  // A refund larger than the month's spending leaves a negative net.
  assert.equal(spentByCategory([move(-1_000, "shoes", "EXPENSE"), move(5_000, "shoes", "EXPENSE")]).get("shoes"), -4_000);
});

test("voided movements and both transfer legs are excluded from every total", () => {
  const month = [
    move(-50_000, null, null, { paired: true }),
    move(50_000, null, null, { paired: true }),
    move(-9_900, "food", "EXPENSE", { voided: true }),
    move(-2_500, "food", "EXPENSE"),
  ];
  assert.equal(month.filter(counts).length, 1);
  assert.deepEqual(summarize(month), { incomeCents: 0, expenseCents: 2_500, netCents: -2_500 });
  assert.equal(spentByCategory(month).get("food"), 2_500);
});

test("excluded cash movements leave income, expenses and category spending without changing other movements", () => {
  const rows = [
    move(5000, null, null, { excluded: true }),
    move(-1200, "food", "EXPENSE", { excluded: true }),
    move(-800, "food", "EXPENSE"),
  ];
  assert.deepEqual(summarize(rows), { incomeCents: 0, expenseCents: 800, netCents: -800 });
  assert.equal(spentByCategory(rows).get("food"), 800);
  assert.deepEqual(summarize(rows.map((row) => ({ ...row, excluded: false }))), { incomeCents: 5000, expenseCents: 2000, netCents: 3000 });
});

test("integer cents stay exact where floating point would drift", () => {
  const month = Array.from({ length: 10 }, () => move(-10, "food", "EXPENSE"));
  assert.equal(spentByCategory(month).get("food"), 100);
  assert.equal(summarize([move(10, null, null), move(20, null, null)]).incomeCents, 30);
});

test("the applicable limit is the month's override, else the latest base from that month or earlier", () => {
  const rows: LimitRow[] = [
    { month: "2026-09", kind: "BASE", limitCents: 10_000 },
    { month: "2026-11", kind: "BASE", limitCents: 15_000 },
    { month: "2026-12", kind: "OVERRIDE", limitCents: 30_000 },
  ];
  const limit = (month: string) => applicableLimit(rows, month).limitCents;
  assert.equal(limit("2026-08"), null); // before any budget existed
  assert.equal(limit("2026-10"), 10_000); // frozen: the later base does not reach back
  assert.equal(limit("2026-11"), 15_000);
  assert.equal(limit("2026-12"), 30_000); // override wins for its month only
  assert.equal(limit("2027-01"), 15_000);
  assert.equal(applicableLimit(rows, "2026-12").source, "override");
});

test("a base without a limit ends the budget from that month onward", () => {
  const rows: LimitRow[] = [{ month: "2026-01", kind: "BASE", limitCents: 5_000 }, { month: "2026-06", kind: "BASE", limitCents: null }];
  assert.equal(applicableLimit(rows, "2026-05").limitCents, 5_000);
  assert.deepEqual(applicableLimit(rows, "2026-06"), { limitCents: null, source: "none" });
});

test("variance is limit minus net spent, and absent without a limit", () => {
  assert.equal(varianceOf(10_000, 6_000), 4_000);
  assert.equal(varianceOf(10_000, 12_500), -2_500);
  assert.equal(varianceOf(10_000, -500), 10_500);
  assert.equal(varianceOf(null, 6_000), null);
});

test("phrases are normalised without case, accents or punctuation", () => {
  assert.equal(normalizePhrase("  CAFFÈ   d'Orzo! "), "caffe d orzo");
  assert.equal(normalizePhrase("Società Acqua-Gas"), "societa acqua gas");
});

test("the longest matching phrase wins and ties resolve deterministically", () => {
  const rules = [
    { id: "3", phrase: "coop", categoryId: "groceries" },
    { id: "1", phrase: "coop pharmacy", categoryId: "health" },
    { id: "2", phrase: "pharmacy", categoryId: "other" },
  ];
  assert.equal(matchRule("COOP Pharmacy via Roma", rules)?.categoryId, "health");
  assert.equal(matchRule("Coop checkout", rules)?.categoryId, "groceries");
  assert.equal(matchRule("Cooperative bank", rules), null, "whole words only");
  assert.equal(matchRule("nothing relevant", rules), null);

  // Equal length: alphabetical phrase, then id. Row order must not matter.
  const tied = [
    { id: "b", phrase: "bar", categoryId: "2" },
    { id: "a", phrase: "gym", categoryId: "1" },
  ];
  assert.equal(matchRule("bar gym", tied)?.categoryId, "2");
  assert.equal(matchRule("bar gym", [...tied].reverse())?.categoryId, "2");
});

test("history suggests the usual category for similar descriptions of the same kind", () => {
  const row = (description: string, categoryId: string, kind: HistoryRow["kind"] = "EXPENSE"): HistoryRow => ({ description, categoryId, kind });

  // Exact match: most frequent category, then the most recent (history is newest first).
  assert.equal(suggestFromHistory("ESSELUNGA", "EXPENSE", [row("esselunga", "fun"), row("Esselunga", "food"), row("Esselunga!", "food")]), "food");
  assert.equal(suggestFromHistory("esselunga", "EXPENSE", [row("Esselunga", "fun"), row("Esselunga", "food")]), "fun");

  // Token overlap; numbers and short tokens do not count.
  assert.equal(suggestFromHistory("esselunga via roma", "EXPENSE", [row("Esselunga", "food")]), "food");
  assert.equal(suggestFromHistory("PAGAMENTO POS ESSELUNGA VIA ROMA MILANO", "EXPENSE", [row("Esselunga", "food")]), "food");
  assert.equal(suggestFromHistory("Bonifico 12345 al", "EXPENSE", [row("Rata 12345 al", "home")]), null);

  // The opposite kind is never suggested.
  assert.equal(suggestFromHistory("Stipendio ACME", "EXPENSE", [row("Stipendio ACME", "salary", "INCOME")]), null);
  assert.equal(suggestFromHistory("Stipendio ACME", "INCOME", [row("Stipendio ACME", "salary", "INCOME")]), "salary");

  // Boilerplate shared by several categories does not match on its own.
  const bank = [row("PAGAMENTO POS FARMACIA", "health"), row("PAGAMENTO POS BAR SOLE", "fun")];
  assert.equal(suggestFromHistory("Pagamento POS Esselunga", "EXPENSE", bank), null);
  assert.equal(suggestFromHistory("Pagamento POS farmacia comunale", "EXPENSE", bank), "health");

  assert.equal(suggestFromHistory("nothing relevant", "EXPENSE", bank), null);
  assert.equal(suggestFromHistory("  ", "EXPENSE", bank), null);
});

test("a spread splits an expense into shares that differ by at most a cent and add up exactly", () => {
  const shares = spreadShares(-10_000, "2026-11", 12);
  assert.equal(shares.length, 12);
  assert.deepEqual(shares.slice(0, 5).map((share) => share.cents), [-834, -834, -834, -834, -833]);
  assert.equal(shares.reduce((sum, share) => sum + share.cents, 0), -10_000);
  assert.deepEqual([shares[0].month, shares[1].month, shares[11].month], ["2026-11", "2026-12", "2027-10"]);
  assert.deepEqual(spreadShares(-60_000, "2026-01", 12).map((share) => share.cents), Array(12).fill(-5_000));
});

test("closing a spread early collapses the later shares into the close month", () => {
  const shares = spreadShares(-60_000, "2026-01", 12, "2026-04");
  assert.deepEqual(shares, [
    { month: "2026-01", cents: -5_000 }, { month: "2026-02", cents: -5_000 },
    { month: "2026-03", cents: -5_000 }, { month: "2026-04", cents: -45_000 },
  ]);
  assert.deepEqual(spreadShares(-10_001, "2026-01", 3, "2026-01"), [{ month: "2026-01", cents: -10_001 }]);
  assert.equal(spreadShares(-10_000, "2026-01", 12, "2030-01").length, 12, "a close after the end changes nothing");
});

test("the suggested refund is the unused part after the close month", () => {
  assert.equal(spreadRemaining(-60_000, "2026-01", 12, "2026-04"), 40_000);
  assert.equal(spreadRemaining(-10_000, "2026-11", 12, "2026-11"), 10_000 - 834);
  assert.equal(spreadRemaining(-10_000, "2026-11", 12, "2027-10"), 0);
});

test("monthFlow splits income into spending per category, savings and shortfall", () => {
  const month = [
    move(320_000, "salary", "INCOME"),
    move(-72_000, "home", "EXPENSE"),
    move(-48_000, "food", "EXPENSE"),
    move(8_000, "food", "EXPENSE"), // refund
    move(-5_000, null, null),
    move(-9_000, "paired", "EXPENSE", { paired: true }), // transfer leg: ignored
  ];
  const flow = monthFlow(month);
  assert.deepEqual(flow.categories, [{ categoryId: "home", cents: 72_000 }, { categoryId: "food", cents: 40_000 }]);
  assert.equal(flow.uncategorizedCents, 5_000);
  assert.equal(flow.spentCents, 117_000);
  assert.equal(flow.savingsCents, 203_000);
  assert.equal(flow.shortfallCents, 0);

  // Spending above income is a shortfall, and categories past the top N are grouped.
  const over = monthFlow([move(10_000, "salary", "INCOME"), move(-9_000, "a", "EXPENSE"), move(-4_000, "b", "EXPENSE"), move(-1_000, "c", "EXPENSE")], 2);
  assert.deepEqual(over.categories.map((item) => item.categoryId), ["a", "b"]);
  assert.equal(over.otherCents, 1_000);
  assert.equal(over.savingsCents, 0);
  assert.equal(over.shortfallCents, 4_000);

  // A category with more refunds than purchases is not a flow.
  assert.equal(monthFlow([move(-1_000, "x", "EXPENSE"), move(5_000, "x", "EXPENSE")]).spentCents, 0);
});
