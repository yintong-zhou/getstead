// Month totals and the six-month trend, computed by calc.ts from the user's own movements.

import { db } from "../auth/database.ts";
import { SPREAD_MAX_MONTHS, monthFlow, spreadShares, summarize, type CalcMovement } from "./calc.ts";
import { addMonths, fromDate, monthOf, monthStart, toDate, type Month } from "./dates.ts";

export type CalcRow = CalcMovement & { month: Month };

/**
 * The rows that make up the months `from` to `to`. On a cash basis that is every movement booked in
 * them. On an accrual basis (the user's setting) a spread movement is replaced by its monthly
 * shares, so one booked up to SPREAD_MAX_MONTHS - 1 months before `from` still counts in the window.
 */
export async function loadCalcRows(userId: string, from: Month, to: Month): Promise<CalcRow[]> {
  const { accrualBasis } = await db().user.findUniqueOrThrow({ where: { id: userId }, select: { accrualBasis: true } });
  const end = toDate(monthStart(addMonths(to, 1)));
  const booked = { gte: toDate(monthStart(from)), lt: end };
  const rows = await db().movement.findMany({
    where: accrualBasis
      ? { userId, OR: [{ bookingDate: booked }, { spreadMonths: { not: null }, bookingDate: { gte: toDate(monthStart(addMonths(from, 1 - SPREAD_MAX_MONTHS))), lt: end } }] }
      : { userId, bookingDate: booked },
    select: {
      amountCents: true,
      categoryId: true,
      voidedAt: true,
      transferId: true,
      bookingDate: true,
      spreadMonths: true,
      spreadClosedOn: true,
      category: { select: { kind: true } },
      account: { select: { type: true } },
      user: { select: { excludeCash: true } },
    },
  });
  return rows.flatMap((row): CalcRow[] => {
    const movement: CalcMovement = {
      amountCents: row.amountCents,
      categoryId: row.categoryId,
      categoryKind: row.category?.kind ?? null,
      voided: row.voidedAt !== null,
      paired: row.transferId !== null,
      excluded: row.user.excludeCash && row.account.type === "CASH",
    };
    const month = monthOf(fromDate(row.bookingDate));
    if (!accrualBasis || row.spreadMonths === null) return [{ ...movement, month }];
    const closedIn = row.spreadClosedOn ? monthOf(fromDate(row.spreadClosedOn)) : null;
    return spreadShares(row.amountCents, month, row.spreadMonths, closedIn)
      .filter((share) => share.month >= from && share.month <= to)
      .map((share) => ({ ...movement, amountCents: share.cents, month: share.month }));
  });
}

export async function monthSummary(userId: string, month: Month) {
  return { month, ...summarize(await loadCalcRows(userId, month, month)) };
}

/** The `count` months ending at `end`, oldest first, with zero rows for empty months. */
export async function trend(userId: string, end: Month, count = 6) {
  const start = addMonths(end, 1 - count);
  const rows = await loadCalcRows(userId, start, end);
  return Array.from({ length: count }, (_, index) => {
    const month = addMonths(start, index);
    const { incomeCents, expenseCents } = summarize(rows.filter((row) => row.month === month));
    return { month, incomeCents, expenseCents };
  });
}

/** Where the month's income went (see `monthFlow`). */
export async function monthFlowOf(userId: string, month: Month) {
  return monthFlow(await loadCalcRows(userId, month, month));
}
