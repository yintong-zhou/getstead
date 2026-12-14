// Statements describe past costs only. Neither the amounts nor the adjustments book payments.
import { createHash } from "node:crypto";
import type { CondoCategory, CondoStatement, Prisma } from "../../db/generated/client.ts";
import { db } from "../auth/database.ts";
import { fromDate, romeToday, toDate } from "../cash-flow/dates.ts";
import { ApiError, conflict, notFound } from "../cash-flow/errors.ts";
import { Reader } from "../cash-flow/validate.ts";
import { lockProperty, write } from "./service.ts";
import { MAX_STATEMENT_ITEMS, validStatementItems, validStatementPeriod } from "./statement-calc.ts";

const categoryDto = ({ id, name, archivedAt }: CondoCategory) => ({ id, name, archived: archivedAt !== null });
export type CondoCategoryDto = ReturnType<typeof categoryDto>;

export function statementPropertyId(params: URLSearchParams) {
  return new Reader({ propertyId: params.get("propertyId") }).uuid("propertyId");
}

export async function listCondoCategories(userId: string, propertyId: string, tx: Prisma.TransactionClient = db()) {
  const rows = await tx.condoCategory.findMany({ where: { userId, propertyId }, orderBy: { name: "asc" } });
  return rows.map(categoryDto);
}

const statementItemsQuery = (userId: string, propertyId?: string) => ({
  where: { userId, propertyId }, select: { categoryId: true, amountCents: true },
});

// The same breakdown can arrive in any order. Hash only the editable state and its identity.
function statementDto(row: CondoStatement & { items: { categoryId: string; amountCents: number }[] }) {
  const { id, totalCents, adjustmentCents } = row;
  const items = row.items.map(({ categoryId, amountCents }) => ({ categoryId, amountCents }))
    .sort((a, b) => a.categoryId.localeCompare(b.categoryId));
  const state = { id, periodStart: fromDate(row.periodStart), periodEnd: fromDate(row.periodEnd), totalCents, adjustmentCents, items };
  const version = createHash("sha256").update(JSON.stringify(state)).digest("hex");
  return { ...state, version };
}

// Called only inside write(), after taking the per-user advisory lock.
async function currentStatement(tx: Prisma.TransactionClient, userId: string, id: string, version: string) {
  const row = await tx.condoStatement.findUnique({
    where: { userId_id: { userId, id } }, include: { items: statementItemsQuery(userId) },
  });
  if (!row) throw notFound();
  if (statementDto(row).version !== version) throw conflict("statement_changed");
  return row;
}

export async function getStatementHistory(userId: string, propertyId: string) {
  // Read labels and their statement items from the same snapshot during a concurrent save.
  return db().$transaction(async (tx) => {
    const categories = await listCondoCategories(userId, propertyId, tx);
    const rows = await tx.condoStatement.findMany({
      where: { userId, propertyId }, orderBy: { periodStart: "desc" },
      include: { items: statementItemsQuery(userId, propertyId) },
    });
    const statements = rows.map(statementDto);
    return { statements, categories };
  }, { isolationLevel: "RepeatableRead" });
}
export type StatementHistory = Awaited<ReturnType<typeof getStatementHistory>>;
export type Statement = StatementHistory["statements"][number];

export async function saveCondoCategory(userId: string, input: Record<string, unknown>, id?: string) {
  const reader = new Reader(input);
  const propertyId = id ? undefined : reader.uuid("propertyId");
  const name = id ? reader.optionalText("name", 80) : reader.text("name", 80);
  const archived = id ? reader.optionalBool("archived") : undefined;
  reader.done();
  if (name === undefined && archived === undefined) throw new ApiError(422, "validation", "name");
  try {
    return await write(userId, async (tx) => {
      if (!id) {
        await lockProperty(tx, userId, propertyId!);
        return categoryDto(await tx.condoCategory.create({ data: { userId, propertyId: propertyId!, name: name! } }));
      }
      const where = { userId_id: { userId, id } };
      const current = await tx.condoCategory.findUnique({ where });
      if (!current) throw notFound();
      await lockProperty(tx, userId, current.propertyId);
      const data = { name, archivedAt: archived === undefined ? undefined : archived ? new Date() : null };
      return categoryDto(await tx.condoCategory.update({ where, data }));
    });
  } catch (error) {
    if ((error as { code?: string })?.code === "P2002") throw conflict("duplicate_name");
    throw error;
  }
}

function statementItems(input: unknown, totalCents: number) {
  if (!Array.isArray(input)) throw new ApiError(422, "validation", "items");
  if (input.length > MAX_STATEMENT_ITEMS) throw new ApiError(422, "statement_item_limit", "items");
  const items = input.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new ApiError(422, "validation", "items");
    const reader = new Reader(item);
    const categoryId = reader.uuid("categoryId");
    const amountCents = reader.cents("amountCents", true);
    reader.done();
    return { categoryId, amountCents };
  });
  if (!validStatementItems(totalCents, items)) throw new ApiError(422, "statement_mismatch", "items");
  return items;
}

/** A PATCH replaces the complete breakdown atomically. An empty breakdown is a simple statement. */
export async function saveStatement(userId: string, input: Record<string, unknown>, id?: string) {
  const { items: rawItems, ...fields } = input;
  const reader = new Reader(fields);
  const requestedProperty = id ? undefined : reader.uuid("propertyId");
  const periodStart = reader.date("periodStart");
  const periodEnd = reader.date("periodEnd");
  const totalCents = reader.cents("totalCents", true);
  const adjustmentCents = reader.signedCents("adjustmentCents");
  const version = id ? reader.optionalText("version", 64) : undefined;
  reader.done();
  if (id && !version) throw new ApiError(422, "validation", "version");
  if (!validStatementPeriod(periodStart, periodEnd, romeToday())) throw new ApiError(422, "validation", "periodEnd");
  const items = statementItems(rawItems, totalCents);
  const data = { periodStart: toDate(periodStart), periodEnd: toDate(periodEnd), totalCents, adjustmentCents };

  return write(userId, async (tx) => {
    const current = id ? await currentStatement(tx, userId, id, version!) : null;
    const propertyId = current?.propertyId ?? requestedProperty;
    if (!propertyId) throw notFound();
    await lockProperty(tx, userId, propertyId);
    const overlap = await tx.condoStatement.findFirst({
      where: {
        userId, propertyId, ...(id && { id: { not: id } }),
        periodStart: { lte: data.periodEnd }, periodEnd: { gte: data.periodStart },
      },
      select: { id: true },
    });
    if (overlap) throw conflict("statement_overlap");

    if (items.length) {
      const categories = await tx.condoCategory.findMany({
        where: { userId, propertyId, id: { in: items.map((item) => item.categoryId) } },
        select: { id: true, archivedAt: true },
      });
      if (categories.length !== items.length) throw new ApiError(422, "validation", "categoryId");
      const previous = new Set(current?.items.map((item) => item.categoryId));
      if (categories.some((category) => category.archivedAt && !previous.has(category.id))) throw conflict("category_archived");
    }

    const row = id
      ? await tx.condoStatement.update({ where: { userId_id: { userId, id } }, data })
      : await tx.condoStatement.create({ data: { userId, propertyId, ...data } });
    if (id) await tx.condoStatementItem.deleteMany({ where: { userId, propertyId, statementId: id } });
    if (items.length) await tx.condoStatementItem.createMany({
      data: items.map((item) => ({ userId, propertyId, statementId: row.id, ...item })),
    });
    return statementDto({ ...row, items });
  });
}

export async function deleteStatement(userId: string, id: string, input: Record<string, unknown>) {
  const reader = new Reader(input);
  const version = reader.text("version", 64);
  reader.done();
  await write(userId, async (tx) => {
    const row = await currentStatement(tx, userId, id, version);
    await lockProperty(tx, userId, row.propertyId);
    await tx.condoStatement.delete({ where: { userId_id: { userId, id } } });
  });
}
