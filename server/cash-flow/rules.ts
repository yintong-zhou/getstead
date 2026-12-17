// Category rules: a remembered word or phrase that suggests a category for a movement description.

import type { Prisma } from "../../db/generated/client.ts";
import { db } from "../auth/database.ts";
import { matchRule, normalizePhrase, suggestFromHistory, type CategoryKindName, type HistoryRow, type RuleRow } from "./calc.ts";
import { ApiError, notFound } from "./errors.ts";
import { decryptText, movementContext } from "./text-crypto.ts";
import { Reader } from "./validate.ts";

type Client = Prisma.TransactionClient;
export type RuleDto = RuleRow;

/**
 * Rules that point at an archived category are ignored, so an archived category is never suggested.
 * With a `kind`, rules pointing at a category of the other kind are ignored too.
 */
async function activeRules(client: Client, userId: string, kind: CategoryKindName | null): Promise<RuleRow[]> {
  return client.categoryRule.findMany({
    where: { userId, category: { archivedAt: null, ...(kind ? { kind } : {}) } },
    select: { id: true, phrase: true, categoryId: true },
  });
}

/** How many recent categorised movements the history fallback reads (all decrypted in memory). */
const HISTORY_SIZE = 300;

/** The user's recent movements with an active category, newest first, decrypted in memory only. */
async function recentHistory(client: Client, userId: string): Promise<HistoryRow[]> {
  const rows = await client.movement.findMany({
    where: { userId, voidedAt: null, transferId: null, categoryId: { not: null }, category: { archivedAt: null } },
    select: { id: true, description: true, categoryId: true, category: { select: { kind: true } } },
    orderBy: [{ bookingDate: "desc" }, { createdAt: "desc" }],
    take: HISTORY_SIZE,
  });
  return rows.flatMap((row) => row.categoryId && row.category ? [{
    description: decryptText(userId, movementContext(row.id), row.description),
    categoryId: row.categoryId,
    kind: row.category.kind,
  }] : []);
}

/**
 * Rules first; when none matches, the category the user usually gives to similar descriptions.
 * Both only consider categories of `kind` (any kind when null), so an expense never gets an income
 * category or the other way round. `rule` is null when the suggestion comes from the history.
 */
export async function suggestCategory(client: Client, userId: string, description: string, kind: CategoryKindName | null) {
  const rule = matchRule(description, await activeRules(client, userId, kind));
  if (rule) return { categoryId: rule.categoryId, rule };
  return { categoryId: suggestFromHistory(description, kind, await recentHistory(client, userId)), rule: null };
}

/** Stores or re-points the rule for a phrase. The category must be one of the user's active categories. */
export async function rememberRule(client: Client, userId: string, phraseInput: string, categoryId: string): Promise<RuleDto> {
  const phrase = normalizePhrase(phraseInput);
  if (!phrase || phrase.length > 60) throw new ApiError(422, "validation", "rememberPhrase");
  const category = await client.category.findFirst({ where: { userId, id: categoryId, archivedAt: null }, select: { id: true } });
  if (!category) throw new ApiError(422, "validation", "categoryId");

  return client.categoryRule.upsert({
    where: { userId_phrase: { userId, phrase } },
    create: { userId, phrase, categoryId },
    update: { categoryId },
    select: { id: true, phrase: true, categoryId: true },
  });
}

export async function listRules(userId: string): Promise<RuleDto[]> {
  return db().categoryRule.findMany({
    where: { userId },
    select: { id: true, phrase: true, categoryId: true },
    orderBy: [{ phrase: "asc" }, { id: "asc" }],
  });
}

export async function createRule(userId: string, input: Record<string, unknown>) {
  const reader = new Reader(input);
  const phrase = reader.text("phrase", 60);
  const categoryId = reader.uuid("categoryId");
  reader.done();
  return rememberRule(db(), userId, phrase, categoryId);
}

export async function deleteRule(userId: string, id: string) {
  const { count } = await db().categoryRule.deleteMany({ where: { userId, id } });
  if (!count) throw notFound();
}

/** Read-only: which category would a description get? The description travels in the body, not the URL. */
export async function suggestForDescription(userId: string, input: Record<string, unknown>) {
  const reader = new Reader(input);
  const description = reader.text("description", 200);
  // A refund is filed under an expense category. Without a kind the history of both kinds counts.
  const kind = reader.optionalOneOf("kind", ["EXPENSE", "INCOME", "REFUND"] as const);
  reader.done();
  return suggestCategory(db(), userId, description, kind === "REFUND" ? "EXPENSE" : kind ?? null);
}
