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
import { authenticateToken, createToken, listTokens, revokeToken } from "./tokens.ts";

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
async function user() {
  const { id } = await owner.user.create({
    data: { email: `auto-${randomUUID()}@example.test`, passwordHash: await hashPassword(password) },
    select: { id: true },
  });
  return id;
}

const bearer = (token: string) => `Bearer ${token}`;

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

  assert.equal(await authenticateToken(bearer(created.token)), userId);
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
  assert.equal(await authenticateToken(bearer(forever.token), later(3650)), userId, "no expiry: still valid after ten years");

  const monthly = await createToken(userId, { label: "Monthly", currentPassword: password, expiresInDays: 30 }, now);
  assert.equal(await authenticateToken(bearer(monthly.token), later(29)), userId);
  assert.equal(await authenticateToken(bearer(monthly.token), later(30)), null, "expired at the chosen time");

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
  assert.equal(await authenticateToken(bearer(token)), mine, "another user's revoke changes nothing");
  assert.deepEqual(await listTokens(other), []);

  await revokeToken(mine, id);
  assert.equal(await authenticateToken(bearer(token)), null);
  await rejectsApi(revokeToken(mine, id), 404, "not_found");
});

test("a password change revokes every automation token", async () => {
  const userId = await user();
  const { token } = await createToken(userId, { label: "iPhone", currentPassword: password });
  const session = newToken();
  await db().session.create({ data: { userId, tokenDigest: digestToken(session)!, expiresAt: new Date(Date.now() + 60_000) } });
  await changePassword(userId, { currentPassword: password, newPassword: "new synthetic automation password" }, session);
  assert.equal(await authenticateToken(bearer(token)), null);
  assert.equal(await db().automationToken.count({ where: { userId } }), 0);
});

test("tokens stop working for disabled accounts and temporary passwords", async () => {
  const userId = await user();
  const token = newToken();
  await owner.automationToken.create({ data: { userId, label: "Synthetic", tokenDigest: digestToken(token)! } });
  assert.equal(await authenticateToken(bearer(`gst_${token}`)), userId);
  await owner.user.update({ where: { id: userId }, data: { mustChangePassword: true } });
  assert.equal(await authenticateToken(bearer(`gst_${token}`)), null);
  await owner.user.update({ where: { id: userId }, data: { mustChangePassword: false, disabledAt: new Date() } });
  assert.equal(await authenticateToken(bearer(`gst_${token}`)), null);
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
