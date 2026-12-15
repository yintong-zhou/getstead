/** Bill totals per calendar year, split by utility type. A bill counts in the year its billed period ends. */
export const BILL_TYPES = ["ELECTRICITY", "GAS", "INTERNET"] as const;
export type BillType = (typeof BILL_TYPES)[number];
export type BillYear = Record<BillType, number> & { year: number; total: number };

/** One row per year from the first bill to `upTo` (gaps included as zeros), oldest first. Amounts in integer cents. */
export function billYears(bills: readonly { type: BillType; periodEnd: string; totalCents: number }[], upTo: number): BillYear[] {
  if (!bills.length) return [];
  const first = Math.min(...bills.map((bill) => Number(bill.periodEnd.slice(0, 4))));
  const last = Math.max(upTo, ...bills.map((bill) => Number(bill.periodEnd.slice(0, 4))));
  const rows = new Map<number, BillYear>();
  for (let year = first; year <= last; year++) rows.set(year, { year, ELECTRICITY: 0, GAS: 0, INTERNET: 0, total: 0 });
  for (const bill of bills) {
    const row = rows.get(Number(bill.periodEnd.slice(0, 4)))!;
    row[bill.type] += bill.totalCents;
    row.total += bill.totalCents;
  }
  return [...rows.values()];
}
