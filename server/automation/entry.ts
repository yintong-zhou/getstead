// What an automation token can do: read account and category names, and add one movement.
// Input is shaped for iPhone Shortcuts: the amount arrives as text ("12,50") so no client does
// floating-point arithmetic, and empty fields (unset Shortcut variables) count as absent.

import { db } from "../auth/database.ts";
import { ApiError } from "../cash-flow/errors.ts";
import { romeToday } from "../cash-flow/dates.ts";
import { parseEuros } from "../cash-flow/money.ts";
import { createMovement } from "../cash-flow/movements.ts";
import { Reader } from "../cash-flow/validate.ts";

/** Active account and category names mapped to ids: a Shortcut picks a key from a dictionary. */
export async function automationCatalog(userId: string) {
  const [accounts, categories] = await Promise.all([
    db().account.findMany({ where: { userId, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db().category.findMany({ where: { userId, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, kind: true } }),
  ]);
  const byName = (rows: { id: string; name: string }[]) => Object.fromEntries(rows.map(({ name, id }) => [name, id]));
  return {
    accounts: byName(accounts),
    expenseCategories: byName(categories.filter(({ kind }) => kind === "EXPENSE")),
    incomeCategories: byName(categories.filter(({ kind }) => kind === "INCOME")),
  };
}

export type Entry = {
  accountId: string;
  bookingDate: string;
  description: string;
  categoryId?: string;
  cents: number;
  /** Absent: income when the category is an income category, otherwise expense. */
  type?: "expense" | "income";
};

/** Validates the request body. Pure, so it is unit tested. */
export function readEntry(input: Record<string, unknown>, today = romeToday()): Entry {
  const body = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== "" && value !== null));
  // A Shortcut "Number" arrives as a JSON number; its decimal text is exact for typed amounts.
  if (typeof body.amount === "number" && Number.isFinite(body.amount)) body.amount = String(body.amount);
  const reader = new Reader(body);
  const accountId = reader.uuid("accountId");
  const amount = reader.text("amount", 32);
  const description = reader.text("description", 200);
  const categoryId = reader.optionalUuid("categoryId");
  const type = reader.optionalOneOf("type", ["expense", "income"] as const);
  const bookingDate = reader.optionalDate("date") ?? today;
  reader.done();
  const cents = parseEuros(amount);
  if (cents === null) throw new ApiError(422, "validation", "amount");
  return { accountId, bookingDate, description, categoryId, cents, type };
}

export async function addMovement(userId: string, input: Record<string, unknown>) {
  const entry = readEntry(input);
  const category = entry.categoryId
    ? await db().category.findFirst({ where: { userId, id: entry.categoryId }, select: { kind: true } })
    : null;
  if (entry.categoryId && !category) throw new ApiError(422, "validation", "categoryId");
  const income = (entry.type ?? (category?.kind === "INCOME" ? "income" : "expense")) === "income";

  // Built field by field: nothing else from the request (rememberPhrase, future fields) reaches the service.
  const movement = await createMovement(userId, {
    accountId: entry.accountId,
    bookingDate: entry.bookingDate,
    description: entry.description,
    amountCents: income ? entry.cents : -entry.cents,
    ...(entry.categoryId ? { categoryId: entry.categoryId } : {}),
  });
  const named = movement.categoryId
    ? await db().category.findFirst({ where: { userId, id: movement.categoryId }, select: { name: true } })
    : null;
  return { id: movement.id, amountCents: movement.amountCents, bookingDate: movement.bookingDate, category: named?.name ?? null };
}
