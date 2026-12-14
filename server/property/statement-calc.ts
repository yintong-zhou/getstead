import { addDays, monthOf, parseIsoDate, parseMonth } from "../cash-flow/dates.ts";

type Period = { periodStart: string; periodEnd: string };
type Cost = Period & { totalCents: number; adjustmentCents: number };
type Item = { categoryId: string; amountCents: number };

// Keep even the largest compact JSON edit within the shared 16 KiB request limit.
export const MAX_STATEMENT_ITEMS = 200;

export function validStatementPeriod(start: string, end: string, today: string) {
  return !!parseIsoDate(start) && !!parseIsoDate(end) && !!parseMonth(monthOf(start)) && !!parseMonth(monthOf(end))
    && start <= end && end < today && start.endsWith("-01") && addDays(end, 1).endsWith("-01");
}

export function periodsOverlap(a: Period, b: Period) {
  return a.periodStart <= b.periodEnd && b.periodStart <= a.periodEnd;
}

export function statementMonths({ periodStart, periodEnd }: Period) {
  const [startYear, startMonth] = monthOf(periodStart).split("-").map(Number);
  const [endYear, endMonth] = monthOf(periodEnd).split("-").map(Number);
  return (endYear - startYear) * 12 + endMonth - startMonth + 1;
}

/** Empty items denote a simple statement. The adjustment is never a breakdown item. */
export function validStatementItems(totalCents: number, items: readonly Item[]) {
  if (!items.length) return true;
  const used = new Set<string>();
  let sum = 0n;
  for (const { categoryId, amountCents } of items) {
    if (used.has(categoryId) || !Number.isSafeInteger(amountCents) || amountCents <= 0) return false;
    used.add(categoryId);
    sum += BigInt(amountCents);
  }
  return sum === BigInt(totalCents);
}

export function finalCost({ totalCents, adjustmentCents }: Pick<Cost, "totalCents" | "adjustmentCents">) {
  return totalCents + adjustmentCents;
}

// Round halfway away from zero for both costs and credits.
function roundedRatio(value: number, divisor: number) {
  const n = BigInt(Math.abs(value)), d = BigInt(divisor);
  return Math.sign(value) * Number((2n * n + d) / (2n * d));
}

export function statementMetrics(latest: Cost, previous?: Cost) {
  const cents = finalCost(latest);
  const months = statementMonths(latest);
  const base = previous && addDays(previous.periodEnd, 1) === latest.periodStart && statementMonths(previous) === months
    ? finalCost(previous) : null;
  return {
    cents, monthlyCents: roundedRatio(cents, months),
    changeCents: base === null ? null : cents - base,
    changeBps: base ? roundedRatio((cents - base) * 10_000, Math.abs(base)) : null,
  };
}
