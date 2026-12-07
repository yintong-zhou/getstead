// Automation tokens against the synthetic test database, through the least-privilege runtime role.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server.js";
import { PrismaClient } from "../../db/generated/client.ts";
import { localPostgresUrl } from "../auth/config.ts";
import { digestToken, hashPassword, newToken } from "../auth/crypto.ts";
import { db, disconnectDb } from "../auth/database.ts";
import { sessionCookie } from "../auth/http.ts";
import { createAccount, createCategory } from "../cash-flow/catalog.ts";
import { ApiError } from "../cash-flow/errors.ts";
import { changePassword } from "../profile/service.ts";
import { addMovement, automationCatalog } from "./entry.ts";
import { automation } from "./http.ts";
import { listRequests, recentRequests, requestStats, requestsCsv } from "./requests.ts";
import { parseApiQuery } from "./query.ts";
import { authenticateToken, createToken, listTokens, revokeToken, setApiEnabled, setTokenSuspended } from "./tokens.ts";

let owner: PrismaClient;
const password = "synthetic automation test password";

before(() => {
  const url = localPostgresUrl(process.env.DATABASE_URL);
  assert.equal(url.pathname, "/stead_auth_test", "Use the dedicated synthetic-test database.");
  localPostgresUrl(process.env.DATABASE_ADMIN_URL);
  owner = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_ADMIN_URL }) });
});

after(async () => {
  await owner.$disconnect();
  await disconnectDb();
});

// A fresh user per test: every password check spends one of the five "reauth" attempts per window.
// The API switch is on unless a test turns it off.
async function user(apiEnabled = true) {
  const { id } = await owner.user.create({
    data: { email: `auto-${randomUUID()}@example.test`, passwordHash: await hashPassword(password), apiEnabled },
    select: { id: true },
  });
  return id;
}

const bearer = (token: string) => `Bearer ${token}`;
/** The user a header acts for right now, or null when it is unknown or refused. */
const actingUser = async (header: string, now?: Date) => {
  const token = await authenticateToken(header, now);
  return token && !token.refusal ? token.userId : null;
};

async function rejectsApi(promise: Promise<unknown>, status: number, code: string) {
  await assert.rejects(promise, (error) => error instanceof ApiError && error.status === status && error.code === code);
}

test("creating a token needs the password; the secret is returned once and only its digest is stored", async () => {
  const userId = await user();
  await rejectsApi(createToken(userId, { label: "iPhone", currentPassword: "wrong synthetic password" }), 403, "invalid");
  await rejectsApi(createToken(userId, { label: "iPhone" }), 422, "validation");
  await rejectsApi(createToken(userId, { label: "x".repeat(41), currentPassword: password }), 422, "validation");
  assert.equal(await db().automationToken.count({ where: { userId } }), 0);

  const created = await createToken(userId, { label: "iPhone", currentPassword: password });
  assert.match(created.token, /^gst_[A-Za-z0-9_-]{43}$/);
  const stored = await owner.automationToken.findUniqueOrThrow({ where: { id: created.id } });
  assert.ok(Buffer.from(stored.tokenDigest).equals(digestToken(created.token.slice(4))!));
  assert.ok(!JSON.stringify(await listTokens(userId)).includes(created.token.slice(4)), "the list never carries the secret");

  assert.equal(await actingUser(bearer(created.token)), userId);
  const [listed] = await listTokens(userId);
  assert.equal(listed.label, "iPhone");
  assert.ok(listed.lastUsedAt, "a use records the last-use time");
});

test("a token never expires unless an expiry is chosen at creation", async () => {
  const userId = await user();
  const now = new Date();
  const day = 86_400_000;
  const later = (days: number) => new Date(now.getTime() + days * day);

  const forever = await createToken(userId, { label: "Forever", currentPassword: password }, now);
  assert.equal(await actingUser(bearer(forever.token), later(3650)), userId, "no expiry: still valid after ten years");

  const monthly = await createToken(userId, { label: "Monthly", currentPassword: password, expiresInDays: 30 }, now);
  assert.equal(await actingUser(bearer(monthly.token), later(29)), userId);
  assert.equal(await actingUser(bearer(monthly.token), later(30)), null, "expired at the chosen time");

  const listed = await listTokens(userId);
  assert.deepEqual(listed.map((token) => token.expiresAt), [null, later(30).toISOString()]);
  for (const expiresInDays of [0, 366, "30", 1.5]) {
    await rejectsApi(createToken(userId, { label: "Bad", currentPassword: password, expiresInDays }), 422, "validation");
  }
});

test("a user holds at most ten tokens", async () => {
  const userId = await user();
  await owner.automationToken.createMany({
    data: Array.from({ length: 10 }, (_, index) => ({ userId, label: `Synthetic ${index}`, tokenDigest: digestToken(newToken())! })),
  });
  await rejectsApi(createToken(userId, { label: "Eleventh", currentPassword: password }), 409, "token_limit");
});

test("only the owner can revoke a token, and a revoked token stops working", async () => {
  const [mine, other] = [await user(), await user()];
  const { id, token } = await createToken(mine, { label: "iPhone", currentPassword: password });
  await rejectsApi(revokeToken(other, id), 404, "not_found");
  assert.equal(await actingUser(bearer(token)), mine, "another user's revoke changes nothing");
  assert.deepEqual(await listTokens(other), []);

  await revokeToken(mine, id);
  assert.equal(await actingUser(bearer(token)), null);
  await rejectsApi(revokeToken(mine, id), 404, "not_found");
});

test("a password change revokes every automation token", async () => {
  const userId = await user();
  const { token } = await createToken(userId, { label: "iPhone", currentPassword: password });
  const session = newToken();
  await db().session.create({ data: { userId, tokenDigest: digestToken(session)!, expiresAt: new Date(Date.now() + 60_000) } });
  await changePassword(userId, { currentPassword: password, newPassword: "new synthetic automation password" }, session);
  assert.equal(await actingUser(bearer(token)), null);
  assert.equal(await db().automationToken.count({ where: { userId } }), 0);
});

test("tokens stop working for disabled accounts and temporary passwords", async () => {
  const userId = await user();
  const token = newToken();
  await owner.automationToken.create({ data: { userId, label: "Synthetic", tokenDigest: digestToken(token)! } });
  assert.equal(await actingUser(bearer(`gst_${token}`)), userId);
  await owner.user.update({ where: { id: userId }, data: { mustChangePassword: true } });
  assert.equal(await actingUser(bearer(`gst_${token}`)), null);
  await owner.user.update({ where: { id: userId }, data: { mustChangePassword: false, disabledAt: new Date() } });
  assert.equal(await actingUser(bearer(`gst_${token}`)), null);
});

test("the catalog lists only the user's active accounts and categories", async () => {
  const [mine, other] = [await user(), await user()];
  const bank = await createAccount(mine, { name: "Synthetic bank", type: "CHECKING" });
  const old = await createAccount(mine, { name: "Synthetic old", type: "CASH" });
  await owner.account.update({ where: { id: old.id }, data: { archivedAt: new Date() } });
  const food = await createCategory(mine, { name: "Synthetic food", kind: "EXPENSE" });
  const salary = await createCategory(mine, { name: "Synthetic salary", kind: "INCOME" });
  await createAccount(other, { name: "Other bank", type: "CHECKING" });

  const catalog = await automationCatalog(mine);
  assert.deepEqual(catalog.accounts, { "Synthetic bank": bank.id });
  assert.equal(catalog.expenseCategories["Synthetic food"], food.id);
  assert.equal(catalog.incomeCategories["Synthetic salary"], salary.id);
  assert.equal(catalog.expenseCategories["Synthetic salary"], undefined);
});

test("movements: sign follows the category, and another user's account or category is refused", async () => {
  const [mine, other] = [await user(), await user()];
  const bank = await createAccount(mine, { name: "Synthetic bank", type: "CHECKING" });
  const food = await createCategory(mine, { name: "Synthetic food", kind: "EXPENSE" });
  const salary = await createCategory(mine, { name: "Synthetic salary", kind: "INCOME" });
  const otherBank = await createAccount(other, { name: "Other bank", type: "CHECKING" });
  const otherFood = await createCategory(other, { name: "Other food", kind: "EXPENSE" });

  const expense = await addMovement(mine, { accountId: bank.id, amount: "12,50", description: "Synthetic coffee", categoryId: food.id, date: "2026-12-01" });
  assert.deepEqual({ ...expense, id: undefined }, { id: undefined, amountCents: -1_250, bookingDate: "2026-12-01", category: "Synthetic food", duplicate: false });
  const income = await addMovement(mine, { accountId: bank.id, amount: "1500", description: "Synthetic salary", categoryId: salary.id });
  assert.equal(income.amountCents, 150_000);
  const refund = await addMovement(mine, { accountId: bank.id, amount: "5", description: "Synthetic refund", categoryId: food.id, type: "income" });
  assert.equal(refund.amountCents, 500, "an explicit type wins over the category kind");

  await rejectsApi(addMovement(mine, { accountId: otherBank.id, amount: "1", description: "x" }), 422, "validation");
  await rejectsApi(addMovement(mine, { accountId: bank.id, amount: "1", description: "x", categoryId: otherFood.id }), 422, "validation");
  await rejectsApi(addMovement(other, { accountId: bank.id, amount: "1", description: "x" }), 422, "validation");
  assert.equal(await owner.movement.count({ where: { userId: other } }), 0);
  assert.equal(await owner.movement.count({ where: { userId: mine } }), 3);
});

test("the same movement sent again within two minutes returns the first one instead of a copy", async () => {
  const userId = await user();
  const bank = await createAccount(userId, { name: "Synthetic bank", type: "CHECKING" });
  const food = await createCategory(userId, { name: "Synthetic food", kind: "EXPENSE" });
  const coffee = { accountId: bank.id, amount: "1,20", description: "Synthetic coffee", date: "2026-12-01" };
  const count = () => owner.movement.count({ where: { userId } });
  const now = new Date();

  const first = await addMovement(userId, coffee, now);
  const again = await addMovement(userId, { ...coffee, amount: "1.20", description: " Synthetic coffee " }, new Date(now.getTime() + 60_000));
  assert.deepEqual(again, { ...first, duplicate: true }, "same amount and trimmed description count as the same movement");
  assert.equal(await count(), 1);

  for (const different of [{ amount: "1,30" }, { description: "Synthetic tea" }, { date: "2026-12-02" }, { categoryId: food.id }, { type: "income" }]) {
    assert.equal((await addMovement(userId, { ...coffee, ...different }, now)).duplicate, false, JSON.stringify(different));
  }
  assert.equal(await count(), 6);

  assert.equal((await addMovement(userId, coffee, new Date(Date.now() + 3 * 60_000))).duplicate, false, "after the window it is a new movement");
  await owner.movement.updateMany({ where: { userId }, data: { voidedAt: new Date() } });
  assert.equal((await addMovement(userId, coffee)).duplicate, false, "a voided movement is not a duplicate");
  assert.equal(await count(), 8);
});

test("each token has its own budget: 10 movements and 30 catalog reads per 15 minutes", async () => {
  const userId = await user();
  const [first, second] = [newToken(), newToken()];
  await owner.automationToken.createMany({ data: [first, second].map((token) => ({ userId, label: "Synthetic", tokenDigest: digestToken(token)! })) });
  const request = (limit: "automove" | "autocat", token: string) =>
    automation(async () => ({ ok: true }), { limit })(new NextRequest("http://127.0.0.1/api/automation/x", { headers: { authorization: bearer(`gst_${token}`) } }));

  for (let attempt = 0; attempt < 10; attempt += 1) assert.equal((await request("automove", first)).status, 200);
  const limited = await request("automove", first);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "900");
  assert.deepEqual(await limited.json(), { error: "limited" });
  assert.equal((await request("automove", second)).status, 200, "another token is not affected");
  assert.equal((await request("autocat", first)).status, 200, "catalog reads have their own budget");

  for (let attempt = 1; attempt < 30; attempt += 1) assert.equal((await request("autocat", first)).status, 200);
  assert.equal((await request("autocat", first)).status, 429);
});

test("route wrapper: bearer only, cookies ignored, JSON body required, errors without details", async () => {
  const userId = await user();
  const bank = await createAccount(userId, { name: "Synthetic bank", type: "CHECKING" });
  const { token } = await createToken(userId, { label: "iPhone", currentPassword: password });
  const handler = automation(async ({ userId: id, body }) => addMovement(id, await body()), { limit: "automove", status: 201 });
  const post = (headers: Record<string, string>, body?: string) =>
    handler(new NextRequest("http://127.0.0.1/api/automation/movements", { method: "POST", headers, body }));
  const payload = JSON.stringify({ accountId: bank.id, amount: "3,20", description: "Synthetic bus" });

  const anonymous = await post({ "content-type": "application/json" }, payload);
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get("www-authenticate"), "Bearer");
  assert.equal((await post({ "content-type": "application/json", cookie: `${sessionCookie}=${newToken()}` }, payload)).status, 401);
  assert.equal((await post({ authorization: bearer(`gst_${newToken()}`), "content-type": "application/json" }, payload)).status, 401);

  assert.equal((await post({ authorization: bearer(token), "content-type": "text/plain" }, payload)).status, 400);
  const invalid = await post({ authorization: bearer(token), "content-type": "application/json" }, JSON.stringify({ accountId: bank.id, amount: "abc", description: "x" }));
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), { error: "validation", field: "amount" });

  const created = await post({ authorization: bearer(token), "content-type": "application/json" }, payload);
  assert.equal(created.status, 201);
  assert.equal((await created.json()).amountCents, -320);
  assert.equal(created.headers.get("cache-control")?.includes("no-store"), true);
});

// The movement route as app/api/automation/movements/route.ts builds it (the "@/" alias does not resolve under node --test).
const movementRoute = automation(async ({ userId, body, note }) => {
  const movement = await addMovement(userId, await body());
  note({ movementId: movement.id, code: movement.duplicate ? "duplicate" : null });
  return movement;
}, { limit: "automove", status: 201 });
const postMovement = (token: string, body: Record<string, unknown>) => movementRoute(new NextRequest("http://127.0.0.1/api/automation/movements", {
  method: "POST", headers: { authorization: bearer(token), "content-type": "application/json" }, body: JSON.stringify(body),
}));
const query = (raw: Record<string, string> = {}) => parseApiQuery(raw);

test("API switch: off refuses every token and logs it, tokens survive, on works again", async () => {
  const userId = await user(false);
  const bank = await createAccount(userId, { name: "Synthetic bank", type: "CHECKING" });
  await rejectsApi(createToken(userId, { label: "iPhone", currentPassword: password }), 409, "api_disabled");
  const secret = newToken();
  await owner.automationToken.create({ data: { userId, label: "iPhone", tokenDigest: digestToken(secret)! } });
  const coffee = { accountId: bank.id, amount: "2,40", description: "Synthetic coffee" };

  const refused = await postMovement(`gst_${secret}`, coffee);
  assert.equal(refused.status, 403);
  assert.deepEqual(await refused.json(), { error: "api_disabled" });
  assert.equal(await owner.movement.count({ where: { userId } }), 0);
  assert.equal(await owner.automationToken.count({ where: { userId } }), 1, "turning the API off keeps tokens");

  await rejectsApi(setApiEnabled(userId, { enabled: "yes" }), 422, "validation");
  await rejectsApi(setApiEnabled(userId, { enabled: true, extra: 1 }), 422, "validation");
  assert.deepEqual(await setApiEnabled(userId, { enabled: true }), { enabled: true });
  assert.equal((await postMovement(`gst_${secret}`, coffee)).status, 201);

  const { requests, hasMore, total, pages } = await listRequests(userId, query());
  assert.deepEqual({ hasMore, total, pages }, { hasMore: false, total: 2, pages: 1 });
  assert.deepEqual(requests.map((row) => [row.status, row.code, row.outcome]), [[201, null, "ok"], [403, "api_disabled", "refused"]]);
  assert.equal(requests[0].tokenLabel, "iPhone");
  assert.deepEqual({ ...requests[0].movement, id: undefined }, { id: undefined, bookingDate: requests[0].movement!.bookingDate, description: "Synthetic coffee", amountCents: -240, voided: false });
  const stored = await owner.automationRequest.findFirstOrThrow({ where: { userId, status: 201 } });
  assert.ok(!JSON.stringify(stored).includes("Synthetic coffee") && !JSON.stringify(stored).includes("240"), "the log row holds no description or amount");
});

test("a paused token is refused until it is resumed, and only its owner can pause it", async () => {
  const [mine, other] = [await user(), await user()];
  const bank = await createAccount(mine, { name: "Synthetic bank", type: "CHECKING" });
  const { id, token } = await createToken(mine, { label: "iPhone", currentPassword: password });
  await rejectsApi(setTokenSuspended(other, id, { suspended: true }), 404, "not_found");
  await rejectsApi(setTokenSuspended(mine, id, {}), 422, "validation");

  await setTokenSuspended(mine, id, { suspended: true });
  assert.ok((await listTokens(mine))[0].suspendedAt);
  const paused = await postMovement(token, { accountId: bank.id, amount: "1", description: "Synthetic paused" });
  assert.equal(paused.status, 403);
  assert.deepEqual(await paused.json(), { error: "token_suspended" });

  await setTokenSuspended(mine, id, { suspended: false });
  assert.equal((await postMovement(token, { accountId: bank.id, amount: "1", description: "Synthetic resumed" })).status, 201);
  assert.deepEqual((await listRequests(mine, query())).requests.map((row) => row.code), [null, "token_suspended"]);
});

test("revoking a token or changing the password keeps the request history", async () => {
  const userId = await user();
  const bank = await createAccount(userId, { name: "Synthetic bank", type: "CHECKING" });
  const first = await createToken(userId, { label: "Old phone", currentPassword: password });
  const second = await createToken(userId, { label: "New phone", currentPassword: password });
  await postMovement(first.token, { accountId: bank.id, amount: "1", description: "Synthetic one" });
  await postMovement(second.token, { accountId: bank.id, amount: "2", description: "Synthetic two" });

  await revokeToken(userId, first.id);
  const session = newToken();
  await db().session.create({ data: { userId, tokenDigest: digestToken(session)!, expiresAt: new Date(Date.now() + 60_000) } });
  await changePassword(userId, { currentPassword: password, newPassword: "new synthetic automation password" }, session);
  assert.equal(await db().automationToken.count({ where: { userId } }), 0);
  const { requests } = await listRequests(userId, query());
  assert.deepEqual(requests.map((row) => row.tokenLabel).sort(), ["New phone", "Old phone"]);
  assert.deepEqual((await listRequests(userId, query({ token: first.id }))).requests.map((row) => row.tokenLabel), ["Old phone"]);
});

test("the quota comes from the limiter, and only the first 429 of a window is logged", async () => {
  const userId = await user();
  const secret = newToken();
  const { id } = await owner.automationToken.create({ data: { userId, label: "Synthetic", tokenDigest: digestToken(secret)! } });
  const handler = automation(async () => ({ ok: true }), { limit: "automove" });
  const send = () => handler(new NextRequest("http://127.0.0.1/api/automation/movements", { headers: { authorization: bearer(`gst_${secret}`) } }));

  for (let attempt = 0; attempt < 3; attempt += 1) await send();
  const [token] = await listTokens(userId);
  assert.equal(token.id, id);
  assert.deepEqual({ ...token.quota.moves, resetsAt: Boolean(token.quota.moves.resetsAt) }, { used: 3, max: 10, resetsAt: true });
  assert.deepEqual(token.quota.reads, { used: 0, max: 30, resetsAt: null });

  for (let attempt = 3; attempt < 10; attempt += 1) await send();
  for (let attempt = 0; attempt < 4; attempt += 1) assert.equal((await send()).status, 429);
  assert.equal(await owner.automationRequest.count({ where: { userId, status: 429 } }), 1);
  assert.equal(await owner.automationRequest.count({ where: { userId } }), 11);
  assert.equal((await listTokens(userId))[0].quota.moves.used, 10);
});

test("log, stats and CSV: scoped by user, filtered, with duplicates, voids and safe cells", async () => {
  const [mine, other] = [await user(), await user()];
  const bank = await createAccount(mine, { name: "Synthetic bank", type: "CHECKING" });
  const { token } = await createToken(mine, { label: "=iPhone", currentPassword: password });
  const formula = { accountId: bank.id, amount: "3", description: "=1+1" };
  const created = await (await postMovement(token, formula)).json();
  assert.equal((await (await postMovement(token, formula)).json()).duplicate, true);
  assert.equal((await postMovement(token, { accountId: bank.id, amount: "abc", description: "x" })).status, 422);

  const stats = await requestStats(mine);
  assert.deepEqual({ ...stats.totals, medianMs: typeof stats.totals.medianMs }, {
    total: 3, ok: 2, created: 1, duplicates: 1, refused: 1, limited: 0, errors: 0, medianMs: "number",
  });
  assert.equal(stats.days.length, 30);
  assert.deepEqual(stats.days.at(-1), { date: stats.days.at(-1)!.date, ok: 2, failed: 1 });
  assert.deepEqual(Object.values(stats.byToken), [3]);

  assert.deepEqual((await listRequests(mine, query({ outcome: "duplicate" }))).requests.map((row) => row.outcome), ["duplicate"]);
  assert.deepEqual((await listRequests(mine, query({ outcome: "ok" }))).requests.map((row) => row.code), [null]);
  // Search: token name in any case, error code, exact status; it combines with the outcome filter.
  assert.equal((await listRequests(mine, query({ q: "IPHONE" }))).total, 3);
  assert.deepEqual((await listRequests(mine, query({ q: "valid" }))).requests.map((row) => row.status), [422]);
  assert.deepEqual((await listRequests(mine, query({ q: "422" }))).requests.map((row) => row.code), ["validation"]);
  assert.equal((await listRequests(mine, query({ q: "iphone", outcome: "duplicate" }))).total, 1);
  assert.equal((await listRequests(mine, query({ q: "nothing like it" }))).total, 0);
  assert.equal((await recentRequests(mine, 2)).length, 2);
  assert.deepEqual(await recentRequests(other), []);
  assert.equal((await listRequests(mine, query({ route: "catalog" }))).requests.length, 0);
  assert.equal((await listRequests(mine, query({ from: "2000-01-01", to: "2000-01-31" }))).requests.length, 0);

  await owner.movement.update({ where: { id: created.id }, data: { voidedAt: new Date() } });
  assert.ok((await listRequests(mine, query({ outcome: "ok" }))).requests[0].movement!.voided);

  const csv = await requestsCsv(mine, query());
  const lines = csv.trim().split("\r\n");
  assert.equal(lines[0], "time,token,method,route,status,outcome,code,duration_ms,movement_date,movement_description,movement_amount_eur,movement_voided");
  assert.equal(lines.length, 4);
  assert.ok(lines.every((line) => !line.split(",").some((cell) => /^[=+@]/.test(cell))), "no cell starts like a formula");
  assert.ok(csv.includes("'=iPhone") && csv.includes("'=1+1") && csv.includes(",-3.00,true"));

  assert.deepEqual((await listRequests(other, query())).requests, []);
  assert.equal((await requestStats(other)).totals.total, 0);
  assert.equal((await requestsCsv(other, query())).trim().split("\r\n").length, 1);
  assert.equal((await listRequests(other, query({ token: (await listTokens(mine))[0].id }))).requests.length, 0, "a token filter cannot reach another user's log");
});

test("the log pages by twenty with a total, and a page past the end is empty", async () => {
  const userId = await user();
  const { id } = await owner.automationToken.create({ data: { userId, label: "Synthetic", tokenDigest: digestToken(newToken())! } });
  await owner.automationRequest.createMany({ data: Array.from({ length: 45 }, (_, index) => ({
    userId, tokenId: id, tokenLabel: "Synthetic", method: "GET", route: "/api/automation/catalog", status: 200, durationMs: index,
    createdAt: new Date(Date.now() - index * 1_000),
  })) });
  const page = async (number: number) => listRequests(userId, query({ page: String(number) }));
  const [first, third, fourth] = [await page(1), await page(3), await page(4)];
  assert.deepEqual([first.total, first.pages, first.hasMore, first.requests.length], [45, 3, true, 20]);
  assert.deepEqual([third.hasMore, third.requests.length], [false, 5]);
  assert.deepEqual(first.requests.map((row) => row.durationMs).slice(0, 3), [0, 1, 2], "newest first");
  assert.equal(fourth.requests.length, 0);
});
