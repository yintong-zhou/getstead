// Per-user log of automation requests, behind the API dashboard in Settings. A row holds codes and ids
// only (AGENTS.md logging rule); the movement a request created is joined at read time, scoped by user.

import type { Prisma } from "../../db/generated/client.ts";
import { db } from "../auth/database.ts";
import { RETENTION_DAYS } from "../admin/logs.ts";
import { addDays, fromDate, romeToday, type IsoDate } from "../cash-flow/dates.ts";
import { decryptText, movementContext } from "../cash-flow/text-crypto.ts";
import { outcomeOf, type ApiOutcome, type ApiQuery } from "./query.ts";

/** Short pages: the log is read a page at a time with filters, never as one long list. */
export const REQUEST_PAGE_SIZE = 20;
export const RECENT_REQUESTS = 5;
export const EXPORT_MAX_ROWS = 10_000;
export const STATS_DAYS = 30;
const HOUR = 3_600_000;

export type RequestInput = {
  userId: string; tokenId: string; tokenLabel: string; method: string; route: string;
  status: number; code?: string | null; durationMs: number; movementId?: string | null;
};

let lastPrune = 0;

export async function pruneRequests(now = Date.now()) {
  lastPrune = now;
  await db().automationRequest.deleteMany({ where: { createdAt: { lt: new Date(now - RETENTION_DAYS * 24 * HOUR) } } });
}

/** Writes one row and never throws: the log must not fail the request it describes. */
export async function recordRequest(input: RequestInput) {
  try {
    await db().automationRequest.create({
      data: {
        ...input,
        tokenLabel: input.tokenLabel.slice(0, 40), method: input.method.slice(0, 8), route: input.route.slice(0, 64),
        code: input.code?.replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 64) || null,
        durationMs: Math.max(0, Math.round(input.durationMs)),
      },
      select: { id: true },
    });
    // ponytail: prune piggybacks on traffic (at most hourly per process), like the admin event log.
    if (Date.now() - lastPrune > HOUR) await pruneRequests();
  } catch (error) {
    console.error("automation log write failed", error instanceof Error ? error.name : typeof error);
  }
}

/** The instant a Europe/Rome calendar day starts (DST changes happen at night, after UTC midnight). */
export function romeDayStart(day: IsoDate) {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  const romeHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", hourCycle: "h23" }).format(utcMidnight));
  return new Date(utcMidnight.getTime() - romeHour * HOUR);
}

const OUTCOME_WHERE: Record<ApiOutcome, Prisma.AutomationRequestWhereInput> = {
  ok: { status: { lt: 400 }, OR: [{ code: null }, { code: { not: "duplicate" } }] },
  duplicate: { status: { lt: 400 }, code: "duplicate" },
  refused: { status: { gte: 400, lt: 500, not: 429 } },
  limited: { status: 429 },
  error: { status: { gte: 500 } },
};

const ROUTE_PATH = { catalog: "/api/automation/catalog", movements: "/api/automation/movements" } as const;

/** Free text: token name (any case), error code, or an exact status such as 429. */
function searchWhere(q: string): Prisma.AutomationRequestWhereInput {
  return { OR: [
    { tokenLabel: { contains: q, mode: "insensitive" } },
    { code: { contains: q.toLowerCase().replaceAll(" ", "_") } },
    ...(/^\d{3}$/.test(q) ? [{ status: Number(q) }] : []),
  ] };
}

function whereOf(userId: string, query: Omit<ApiQuery, "page">): Prisma.AutomationRequestWhereInput {
  // AND keeps each filter's own OR (the "ok" outcome, the search) from overwriting another's.
  const filters: Prisma.AutomationRequestWhereInput[] = [
    ...(query.q ? [searchWhere(query.q)] : []),
    ...(query.token ? [{ tokenId: query.token }] : []),
    ...(query.route !== "all" ? [{ route: ROUTE_PATH[query.route] }] : []),
    ...(query.outcome !== "all" ? [OUTCOME_WHERE[query.outcome]] : []),
    ...(query.from ? [{ createdAt: { gte: romeDayStart(query.from) } }] : []),
    ...(query.to ? [{ createdAt: { lt: romeDayStart(addDays(query.to, 1)) } }] : []),
  ];
  return { userId, AND: filters };
}

export type RequestDto = {
  id: string; createdAt: string; tokenId: string; tokenLabel: string; method: string; route: string;
  status: number; code: string | null; durationMs: number; outcome: ApiOutcome;
  movement: { id: string; bookingDate: string; description: string; amountCents: number; voided: boolean } | null;
};

const rowSelect = {
  id: true, createdAt: true, tokenId: true, tokenLabel: true, method: true, route: true,
  status: true, code: true, durationMs: true, movementId: true,
} as const;

type Row = Prisma.AutomationRequestGetPayload<{ select: typeof rowSelect }>;

/** Rows with the movement each one created, decrypted for its owner. Movements are scoped by user. */
async function withMovements(userId: string, rows: Row[]): Promise<RequestDto[]> {
  const ids = [...new Set(rows.flatMap((row) => row.movementId ? [row.movementId] : []))];
  const movements = ids.length === 0 ? [] : await db().movement.findMany({
    where: { userId, id: { in: ids } },
    select: { id: true, bookingDate: true, description: true, amountCents: true, voidedAt: true },
  });
  const byId = new Map(movements.map((row) => [row.id, {
    id: row.id, bookingDate: fromDate(row.bookingDate), description: decryptText(userId, movementContext(row.id), row.description),
    amountCents: row.amountCents, voided: row.voidedAt !== null,
  }]));
  return rows.map(({ movementId, createdAt, ...row }) => ({
    ...row, createdAt: createdAt.toISOString(), outcome: outcomeOf(row.status, row.code),
    movement: movementId ? byId.get(movementId) ?? null : null,
  }));
}

export type RequestPage = { total: number; pages: number; hasMore: boolean; requests: RequestDto[] };

/** One page of the log, newest first, with the number of matching rows. */
export async function listRequests(userId: string, query: ApiQuery): Promise<RequestPage> {
  if (Date.now() - lastPrune > HOUR) await pruneRequests();
  const where = whereOf(userId, query);
  const [total, rows] = await Promise.all([
    db().automationRequest.count({ where }),
    db().automationRequest.findMany({
      where, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: REQUEST_PAGE_SIZE, skip: (query.page - 1) * REQUEST_PAGE_SIZE, select: rowSelect,
    }),
  ]);
  return {
    total, pages: Math.max(1, Math.ceil(total / REQUEST_PAGE_SIZE)),
    hasMore: query.page * REQUEST_PAGE_SIZE < total, requests: await withMovements(userId, rows),
  };
}

/** The latest few requests, for the API page. */
export async function recentRequests(userId: string, take = RECENT_REQUESTS) {
  const rows = await db().automationRequest.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, select: rowSelect });
  return withMovements(userId, rows);
}

export type DayCount = { date: IsoDate; ok: number; failed: number };

/** One entry per day from `days - 1` days before `today` through `today`, zero where nothing was logged. Pure. */
export function fillDays(rows: DayCount[], today: IsoDate, days = STATS_DAYS): DayCount[] {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  return Array.from({ length: days }, (_, index) => {
    const date = addDays(today, index - days + 1);
    return byDate.get(date) ?? { date, ok: 0, failed: 0 };
  });
}

export type RequestStats = {
  days: DayCount[];
  totals: { total: number; ok: number; created: number; duplicates: number; refused: number; limited: number; errors: number; medianMs: number | null };
  /** Requests per token id in the window, for the token list. */
  byToken: Record<string, number>;
};

/** Counts for the last 30 Rome days. */
export async function requestStats(userId: string, now = new Date()): Promise<RequestStats> {
  const today = romeToday(now);
  const since = romeDayStart(addDays(today, 1 - STATS_DAYS));
  const [days, [totals], tokens] = await Promise.all([
    db().$queryRaw<DayCount[]>`
      SELECT to_char(created_at AT TIME ZONE 'Europe/Rome', 'YYYY-MM-DD') AS date,
        count(*) FILTER (WHERE status < 400)::int AS ok,
        count(*) FILTER (WHERE status >= 400)::int AS failed
      FROM stead_automation_requests
      WHERE user_id = ${userId}::uuid AND created_at >= ${since}
      GROUP BY 1`,
    db().$queryRaw<[Omit<RequestStats["totals"], "medianMs"> & { medianMs: number | null }]>`
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status < 400)::int AS ok,
        count(*) FILTER (WHERE movement_id IS NOT NULL AND code IS DISTINCT FROM 'duplicate')::int AS created,
        count(*) FILTER (WHERE status < 400 AND code = 'duplicate')::int AS duplicates,
        count(*) FILTER (WHERE status >= 400 AND status < 500 AND status <> 429)::int AS refused,
        count(*) FILTER (WHERE status = 429)::int AS limited,
        count(*) FILTER (WHERE status >= 500)::int AS errors,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)::float8 AS "medianMs"
      FROM stead_automation_requests
      WHERE user_id = ${userId}::uuid AND created_at >= ${since}`,
    db().automationRequest.groupBy({ by: ["tokenId"], where: { userId, createdAt: { gte: since } }, _count: { _all: true } }),
  ]);
  return {
    days: fillDays(days, today),
    totals: { ...totals, medianMs: totals.medianMs === null ? null : Math.round(totals.medianMs) },
    byToken: Object.fromEntries(tokens.map((row) => [row.tokenId, row._count._all])),
  };
}

/** Exact decimal text for integer cents, without floating point: -1250 → "-12.50". */
export function centsText(cents: number) {
  const abs = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * One CSV cell. Text that a spreadsheet would read as a formula (= + - @, tab, CR) gets a leading
 * apostrophe, since descriptions come from Shortcut input; numbers are written as they are.
 */
export function csvCell(value: string | number | boolean | null) {
  if (value === null) return "";
  if (typeof value !== "string") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n;]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

const CSV_HEADER = ["time", "token", "method", "route", "status", "outcome", "code", "duration_ms", "movement_date", "movement_description", "movement_amount_eur", "movement_voided"];

/** The filtered log as CSV, newest first, at most EXPORT_MAX_ROWS rows. */
export async function requestsCsv(userId: string, query: ApiQuery) {
  const rows = await db().automationRequest.findMany({
    where: whereOf(userId, query), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: EXPORT_MAX_ROWS, select: rowSelect,
  });
  const lines = (await withMovements(userId, rows)).map((row) => [
    ...[row.createdAt, row.tokenLabel, row.method, row.route, row.status, row.outcome, row.code, row.durationMs,
      row.movement?.bookingDate ?? null, row.movement?.description ?? null].map(csvCell),
    // Server-made decimal text, written as is so a negative amount keeps its sign.
    row.movement ? centsText(row.movement.amountCents) : "",
    csvCell(row.movement?.voided ?? null),
  ].join(","));
  return [CSV_HEADER.join(","), ...lines].join("\r\n") + "\r\n";
}
