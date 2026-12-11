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

/** A past categorised movement, used to suggest a category when no rule matches. */
export type HistoryRow = { description: string; categoryId: string; kind: CategoryKindName };

/** Minimum Dice overlap of significant tokens for a non-exact match. */
const HISTORY_MIN_SCORE = 0.5;

/** Significant tokens: at least 3 characters and no digits (dates, card and reference numbers). */
const tokensOf = (normalized: string) =>
  new Set(normalized.split(" ").filter((token) => token.length >= 3 && !/\p{N}/u.test(token)));

/**
 * The category the user usually gives to similar descriptions of the same kind, or null.
 * `history` is ordered newest first. An exact normalized match beats any token overlap. Tokens seen
 * with two or more categories (bank boilerplate such as "pagamento pos") are ignored, since they
 * tell categories apart no better than chance. Among the best-scoring rows the most frequent
 * category wins, and ties go to the most recent.
 * ponytail: plain token overlap; with a one-category history boilerplate still matches, add IDF weights if that bites.
 */
export function suggestFromHistory(description: string, kind: CategoryKindName | null, history: readonly HistoryRow[]): string | null {
  const target = normalizePhrase(description);
  if (!target) return null;
  const rows = history.filter((row) => !kind || row.kind === kind).map((row) => ({ ...row, text: normalizePhrase(row.description) }));

  const owner = new Map<string, string | null>();
  const rowTokens = rows.map((row) => {
    const tokens = tokensOf(row.text);
    for (const token of tokens) owner.set(token, owner.has(token) && owner.get(token) !== row.categoryId ? null : row.categoryId);
    return tokens;
  });
  const useful = (tokens: Set<string>) => [...tokens].filter((token) => owner.get(token) !== null);
  // Only tokens seen with exactly one category count on the new side, so extra unseen words
  // ("esselunga via roma milano") do not dilute the score.
  const wanted = new Set([...tokensOf(target)].filter((token) => owner.get(token)));

  const scores = rows.map((row, index) => {
    if (row.text === target) return 2;
    const tokens = useful(rowTokens[index]);
    if (!tokens.length || !wanted.size) return 0;
    const hits = tokens.filter((token) => wanted.has(token)).length;
    return (2 * hits) / (tokens.length + wanted.size);
  });
  const best = Math.max(0, ...scores);
  if (best < HISTORY_MIN_SCORE) return null;

  // Map iteration follows insertion order, which is recency, so a strict ">" keeps the most recent on ties.
  const counts = new Map<string, number>();
  scores.forEach((score, index) => {
    if (score === best) counts.set(rows[index].categoryId, (counts.get(rows[index].categoryId) ?? 0) + 1);
  });
  let winner: string | null = null;
  let top = 0;
  for (const [categoryId, count] of counts) if (count > top) [winner, top] = [categoryId, count];
  return winner;
}

/** Categories shown individually in the monthly flow; the rest are grouped as "other". */
export const FLOW_TOP_CATEGORIES = 6;

/**
 * Where a month's income went: net spending per expense category (largest first), what is left as
 * savings, or the shortfall when spending exceeds income. Only positive spending is a flow, so a
 * category whose refunds exceed its purchases is left out and `spentCents` is the sum of what is shown.
 */
export function monthFlow(movements: readonly CalcMovement[], top = FLOW_TOP_CATEGORIES) {
  const { incomeCents, expenseCents } = summarize(movements);
  const byCategory = spentByCategory(movements);
  let categorised = 0;
  for (const cents of byCategory.values()) categorised += cents;
  const uncategorizedCents = Math.max(0, expenseCents - categorised);
  const ranked = [...byCategory].filter(([, cents]) => cents > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const categories = ranked.slice(0, top).map(([categoryId, cents]) => ({ categoryId, cents }));
  const otherCents = ranked.slice(top).reduce((sum, [, cents]) => sum + cents, 0);
  const spentCents = categories.reduce((sum, item) => sum + item.cents, 0) + otherCents + uncategorizedCents;
  return {
    incomeCents, spentCents, categories, otherCents, uncategorizedCents,
    savingsCents: Math.max(0, incomeCents - spentCents), shortfallCents: Math.max(0, spentCents - incomeCents),
  };
}

export type MonthFlow = ReturnType<typeof monthFlow>;
