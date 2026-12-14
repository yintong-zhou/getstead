import { addDays, addMonths, FIRST_MONTH, monthStart, parseMonth } from "../../server/cash-flow/dates.ts";
import { statementMonths, validStatementPeriod } from "../../server/property/statement-calc.ts";
import { MAX_PAYABLE_CENTS, parseEurosUpTo } from "./numbers.ts";

export function statementPeriod(start: string, end: string, today: string) {
  if (!parseMonth(start) || !parseMonth(end)) return null;
  const periodStart = monthStart(start);
  const periodEnd = addDays(monthStart(addMonths(end, 1)), -1);
  if (!validStatementPeriod(periodStart, periodEnd, today)) return null;
  const dates = { periodStart, periodEnd };
  const previous = addMonths(start, -statementMonths(dates));
  return { dates, previous: previous < FIRST_MONTH ? null : { start: previous, end: addMonths(start, -1) } };
}

export const parseStatementAmount = (value: string) => parseEurosUpTo(value, MAX_PAYABLE_CENTS);

export function statementAmounts(total: string, kind: string, adjustment: string, amounts: Record<string, string>) {
  const totalCents = parseStatementAmount(total);
  const balance = kind === "none" ? 0 : parseStatementAmount(adjustment);
  const adjustmentCents = balance === null ? null : kind === "credit" ? -balance : balance;
  const items = [];
  let remainder = totalCents;
  for (const [categoryId, value] of Object.entries(amounts)) {
    if (!value.trim()) continue;
    const amountCents = parseStatementAmount(value);
    if (amountCents === null) return { totalCents, adjustmentCents, items: null, remainder: null };
    items.push({ categoryId, amountCents });
    if (remainder !== null) remainder -= amountCents;
  }
  return { totalCents, adjustmentCents, items, remainder };
}
