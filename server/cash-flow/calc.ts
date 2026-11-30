// Deterministic finance rules. Pure functions over integer cents: no database, clock or locale.

import { addMonths, type Month } from "./dates.ts";

export type CategoryKindName = "EXPENSE" | "INCOME";

/** The fields of a movement that totals depend on. */
export type CalcMovement = {
  amountCents: number;
  categoryId: string | null;
  categoryKind: CategoryKindName | null;
  voided: boolean;
  paired: boolean;
  excluded?: boolean;
};

/** Voided movements and both legs of a transfer never reach any total. */
export function counts(movement: CalcMovement) {
  return !movement.voided && !movement.paired && !movement.excluded;
}

/**
 * Net spending of one movement. A movement in an expense category subtracts its signed amount, so
 * a refund (positive amount) reduces spending. Uncategorised movements are spending when negative.
 * Zero for anything that counts as income instead.
 */
function expenseOf(movement: CalcMovement) {
  if (movement.categoryKind === "EXPENSE") return -movement.amountCents;
  if (movement.categoryKind === null && movement.amountCents < 0) return -movement.amountCents;
  return 0;
}

function incomeOf(movement: CalcMovement) {
  if (movement.categoryKind === "INCOME") return movement.amountCents;
  if (movement.categoryKind === null && movement.amountCents > 0) return movement.amountCents;
  return 0;
}

export function summarize(movements: readonly CalcMovement[]) {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const movement of movements) {
    if (!counts(movement)) continue;
    incomeCents += incomeOf(movement);
    expenseCents += expenseOf(movement);
  }
  return { incomeCents, expenseCents, netCents: incomeCents - expenseCents };
}

/** Net spent per expense category (refunds included). Income categories and transfers never appear. */
export function spentByCategory(movements: readonly CalcMovement[]) {
  const spent = new Map<string, number>();
  for (const movement of movements) {
    if (!counts(movement) || movement.categoryKind !== "EXPENSE" || !movement.categoryId) continue;
    spent.set(movement.categoryId, (spent.get(movement.categoryId) ?? 0) + expenseOf(movement));
  }
  return spent;
}

export type LimitRow = { month: Month; kind: "BASE" | "OVERRIDE"; limitCents: number | null };

/**
 * The limit that applies to `month`: that month's override if there is one, otherwise the latest
 * base that starts on or before it. A null limit means the category has no budget.
 */
export function applicableLimit(rows: readonly LimitRow[], month: Month) {
  const override = rows.find((row) => row.kind === "OVERRIDE" && row.month === month);
  if (override) return { limitCents: override.limitCents, source: "override" as const };

  let base: LimitRow | undefined;
  for (const row of rows) {
    if (row.kind === "BASE" && row.month <= month && (!base || row.month > base.month)) base = row;
  }
  return base?.limitCents != null
    ? { limitCents: base.limitCents, source: "base" as const }
    : { limitCents: null, source: "none" as const };
}

/** Positive variance means room left; negative means over the limit. */
export function varianceOf(limitCents: number | null, spentCents: number) {
  return limitCents === null ? null : limitCents - spentCents;
}

// ---- Spread (accrual) expenses -------------------------------------------------------------------

export const SPREAD_MIN_MONTHS = 2;
export const SPREAD_MAX_MONTHS = 60;

/**
 * The monthly shares of a spread movement, from its booking month. Shares differ by at most one cent:
 * the leftover cents go one each to the first months, so they always add up to the exact amount.
 * After an early close, every share past the close month collapses into the close month.
 */
export function spreadShares(amountCents: number, start: Month, months: number, closedIn: Month | null = null) {
  const sign = Math.sign(amountCents);
  const base = Math.floor(Math.abs(amountCents) / months);
  const extra = Math.abs(amountCents) % months;
  const last = closedIn === null || closedIn < start ? null : closedIn;
  const shares: { month: Month; cents: number }[] = [];
  for (let index = 0; index < months; index++) {
    const month = addMonths(start, index);
    const cents = sign * (base + (index < extra ? 1 : 0));
    if (last !== null && month > last) shares[shares.length - 1].cents += cents;
    else shares.push({ month, cents });
  }
  return shares;
}

/** The part of a spread not yet used by the end of `closeMonth`, as a positive amount: the suggested refund. */
export function spreadRemaining(amountCents: number, start: Month, months: number, closeMonth: Month) {
  return Math.abs(spreadShares(amountCents, start, months).filter((share) => share.month > closeMonth)
    .reduce((sum, share) => sum + share.cents, 0));
}

// ---- Category rules ----------------------------------------------------------------------------

/** Lower case, without accents, with punctuation and runs of whitespace reduced to single spaces. */
export function normalizePhrase(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export type RuleRow = { id: string; phrase: string; categoryId: string };

/**
 * The rule whose phrase occurs in the description as whole words. The longest phrase wins; equal
 * lengths go to the alphabetically first phrase, then the smaller id, so the outcome never depends
 * on row order.
 */
export function matchRule<T extends RuleRow>(description: string, rules: readonly T[]): T | null {
  const haystack = ` ${normalizePhrase(description)} `;
  let best: T | null = null;
  for (const rule of rules) {
    if (!rule.phrase || !haystack.includes(` ${rule.phrase} `)) continue;
    if (
      !best ||
      rule.phrase.length > best.phrase.length ||
      (rule.phrase.length === best.phrase.length &&
        (rule.phrase < best.phrase || (rule.phrase === best.phrase && rule.id < best.id)))
    ) best = rule;
  }
  return best;
}
