// Euro text to and from integer cents, without floating point. Pure, so it is unit tested.

import type { Locale } from "../server/locale.ts";
import { parseEuros, resolveAmountExpression } from "../server/cash-flow/money.ts";

export { parseEuros, resolveAmountExpression };

/** Like parseEuros, but zero is allowed (a budget limit of nothing). */
export function parseLimit(text: string): number | null {
  const resolved = resolveAmountExpression(text, 2);
  if (resolved === null) return null;
  return /^0+(?:[.,]0{1,2})?$/.test(resolved.trim()) ? 0 : parseEuros(resolved);
}

/** Cents as an editable euro string using the locale's decimal separator. */
export function editableEuros(cents: number, locale: Locale) {
  const value = Math.abs(cents);
  return `${Math.floor(value / 100)}${locale === "it" ? "," : "."}${String(value % 100).padStart(2, "0")}`;
}

/** A fixed mask does not disclose the number of digits in an amount. */
export function privateAmount(value: string, hidden: boolean) {
  return hidden ? "******" : value;
}
