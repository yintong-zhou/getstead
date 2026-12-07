// Synthetic-only tests: refuse non-local URLs before creating any data.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { before, after } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server.js";
import { PrismaClient } from "../../db/generated/client.ts";
import { localPostgresUrl } from "../auth/config.ts";
import { digestToken, newToken } from "../auth/crypto.ts";
import { sessionCookie } from "../auth/http.ts";
import { api } from "../cash-flow/http.ts";
import { db, disconnectDb } from "../auth/database.ts";
import { createAccount, updateAccount } from "../cash-flow/catalog.ts";
import { encryptText, movementContext } from "../cash-flow/text-crypto.ts";
import { getNetWorth, recordCheck } from "../net-worth/service.ts";
import { searchMarket } from "./market-data.ts";
import { countVoidedTransactions, createInstrument, deleteInstrument, deleteTransaction, purgeVoidedTransactions, updateInstrument, listInstruments, createTransaction, updateTransaction, listTransactions, listTransactionsPage, listQuotes, recordQuote, deleteQuote, getPortfolio, refreshMarketQuotes, linkInstrumentMarket, setupInstrument } from "./service.ts";

let admin: PrismaClient;
before(() => {
  assert.equal(localPostgresUrl(process.env.DATABASE_URL).pathname, "/stead_auth_test");
  localPostgresUrl(process.env.DATABASE_ADMIN_URL);
  admin = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_ADMIN_URL }) });
});
after(async () => { await admin?.$disconnect(); await disconnectDb(); });

async function fixture() {
  const { id: userId } = await admin.user.create({ data: { email: `m3-${randomUUID()}@example.test`, passwordHash: "synthetic" } });
  const account = await createAccount(userId, { name: "Synthetic broker", type: "BROKERAGE" });
  const instrument = await createInstrument(userId, { name: "Synthetic ETF", kind: "ETF" });
  return { userId, account, instrument };
}
const buy = (accountId: string, instrumentId: string, extra = {}) => ({ accountId, instrumentId, type: "BUY", tradeDate: "2026-11-02", quantity: "10", amountCents: 60_000, feesCents: 0, taxWithheldCents: 0, ...extra });
const rejects = (promise: Promise<unknown>, status: number, code?: string) => assert.rejects(promise, (error: unknown) => {
  const failure = error as { status?: number; code?: string };
  return failure.status === status && (!code || failure.code === code);
});

test("transaction history pages stable results and combines filters within the current user", async () => {
  const owner = await fixture(), other = await fixture();
  const november = Array.from({ length: 26 }, (_, index) => ({
    userId: owner.userId, accountId: owner.account.id, instrumentId: owner.instrument.id,
    type: "BUY" as const, tradeDate: new Date("2026-11-30"), ordinal: index + 1, amountCents: 100n, quantity: "1",
    feesCents: 0n, taxWithheldCents: 0n,
  }));
  await admin.investmentTransaction.createMany({ data: [
    ...november,
    { ...november[0], tradeDate: new Date("2026-12-01") },
    { ...november[0], userId: other.userId, accountId: other.account.id, instrumentId: other.instrument.id },
  ] });
  const query = { month: "2026-11", type: "BUY" as const, accountId: owner.account.id, instrumentId: owner.instrument.id };
  const first = await listTransactionsPage(owner.userId, { ...query, page: 1 });
  const second = await listTransactionsPage(owner.userId, { ...query, page: 2 });
  assert.equal(first.transactions.length, 25);
  assert.deepEqual(first.transactions.map(({ ordinal }) => ordinal), Array.from({ length: 25 }, (_, index) => 26 - index));
  assert.deepEqual(second.transactions.map(({ ordinal }) => ordinal), [1]);
  assert.deepEqual([first.hasMore, second.hasMore], [true, false]);
  assert.deepEqual((await listTransactionsPage(other.userId, { ...query, page: 1 })).transactions, []);
  assert.deepEqual((await listTransactionsPage(owner.userId, { ...query, type: "SELL", page: 1 })).transactions, []);
  assert.deepEqual((await listTransactions(owner.userId, 5)).map(({ tradeDate, ordinal }) => [tradeDate, ordinal]), [
    ["2026-12-01", 1], ["2026-11-30", 26], ["2026-11-30", 25], ["2026-11-30", 24], ["2026-11-30", 23],
  ]);
  assert.equal((await listInstruments(owner.userId))[0].transactionCount, 27);
});

test("instrument setup links a unique ISIN and falls back to the ticker when an ISIN has no match", async () => {
  const { userId } = await fixture();
  const paris = { symbol: "TEST.PA", name: "Example ETF", market: "Paris", currency: "EUR" };
  const calls: string[] = [];
  const lookup = async (query: string) => {
    calls.push(query);
    return query === "XS0000000001" || query === "TEST" ? [paris] : [];
  };
  const byIsin = await setupInstrument(userId, { name: "ISIN ETF", kind: "ETF", isin: "XS0000000001", symbol: "TEST" }, lookup);
  assert.equal(byIsin.status, "created");
  assert.equal(byIsin.instrument.market?.symbol, paris.symbol);
  assert.deepEqual(calls, ["XS0000000001"]);
  const byTicker = await setupInstrument(userId, { name: "Ticker ETF", kind: "ETF", isin: "XS0000000002", symbol: "TEST" }, lookup);
  assert.equal(byTicker.status, "created");
  assert.equal(byTicker.instrument.market?.symbol, paris.symbol);
  assert.deepEqual(calls, ["XS0000000001", "XS0000000002", "TEST"]);
});

test("ambiguous tickers require a verified choice before an instrument is created", async () => {
  const { userId } = await fixture();
  const paris = { symbol: "TEST.PA", name: "Example ETF", market: "Paris", currency: "EUR" };
  const london = { ...paris, symbol: "TEST.L", market: "London", currency: "GBP" };
  const lookup = async () => [paris, london, { ...paris, symbol: "OTHER.PA" }];
  const input = { name: "New ETF", kind: "ETF", symbol: "TEST" };
  const before = (await listInstruments(userId)).length;
  assert.deepEqual(await setupInstrument(userId, input, lookup), { status: "choose", listings: [paris, london] });
  await rejects(setupInstrument(userId, { ...input, listingSymbol: "OTHER.PA" }, lookup), 422, "market_unavailable");
  assert.equal((await listInstruments(userId)).length, before);
  const confirmed = await setupInstrument(userId, { ...input, listingSymbol: london.symbol }, lookup);
  assert.equal(confirmed.status, "created");
  assert.equal(confirmed.instrument.market?.symbol, london.symbol);
  assert.equal((await listInstruments(userId)).length, before + 1);
});

test("instrument setup distinguishes no match from an unavailable lookup", async () => {
  const { userId } = await fixture();
  const bond = await setupInstrument(userId, { name: "Bond", kind: "BOND", symbol: "TEST" }, async () => assert.fail("bond lookup"));
  assert.equal(bond.status, "created");
  assert.equal(bond.instrument.market, null);
  assert.equal(bond.quoteLookup, undefined);
  const stock = await setupInstrument(userId, { name: "Unknown Stock", kind: "STOCK", symbol: "UNKNOWN" }, async () => []);
  assert.equal(stock.status, "created");
  assert.equal(stock.instrument.market, null);
  assert.equal(stock.quoteLookup, "unmatched");
  const offline = await setupInstrument(userId, { name: "Offline stock", kind: "STOCK", symbol: "OFFLINE" }, async () => null);
  assert.equal(offline.status, "created");
  assert.equal(offline.instrument.market, null);
  assert.equal(offline.quoteLookup, "unavailable");
});

test("Postgres shares the provider reservation and cached answer between concurrent requests", async (context) => {
  const query = `Synthetic ${randomUUID()}`;
  const cacheKey = `yahoo:search:${query.toLowerCase()}`;
  const now = new Date();
  const environment = { VERCEL: "1", MARKET_DATA_BRIDGE_ORIGIN: "https://bridge.example.test", MARKET_DATA_BRIDGE_SECRET: "synthetic" };
  const previous = Object.keys(environment).map((name) => [name, process.env[name]] as const);
  Object.assign(process.env, environment);
  let calls = 0;
  context.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json([{ symbol: "TEST", name: "Synthetic", market: "XETRA", currency: "EUR" }]);
  });
  try {
    await Promise.all([searchMarket(query, now), searchMarket(query, now)]);
    assert.equal((await searchMarket(query, now))?.[0]?.symbol, "TEST");
    assert.equal(calls, 1);
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await admin.marketCache.deleteMany({ where: { cacheKey } });
    await admin.marketRequest.deleteMany({ where: { attemptedAt: now } });
  }
});

test("daily closes update both investment and net-worth history without mixing users or manual price records", async () => {
  const { userId, account, instrument } = await fixture();
  const other = await fixture();
  const closed = await createInstrument(userId, { name: "Closed ETF", kind: "ETF" });
  for (const id of [instrument.id, closed.id, other.instrument.id]) {
    await admin.instrument.update({ where: { id }, data: { marketSymbol: "TEST", marketName: "Synthetic exchange", marketCurrency: "USD" } });
  }
  await createTransaction(userId, buy(account.id, instrument.id));
  await createTransaction(userId, buy(account.id, closed.id));
  await createTransaction(userId, buy(account.id, closed.id, { type: "SELL", tradeDate: "2026-11-04" }));
  await createTransaction(other.userId, buy(other.account.id, other.instrument.id));
  const now = new Date("2026-11-06T17:00:00Z");
  let requests = 0;
  const fetchClose: NonNullable<Parameters<typeof refreshMarketQuotes>[2]> = async () => {
    requests++;
    return { asOf: "2026-11-05", unitPrice: "75", currency: "USD", fxRate: "0.9", fxAsOf: "2026-11-05" };
  };
  assert.deepEqual(await refreshMarketQuotes(userId, now, fetchClose), { changed: true, unavailable: 0 });
  assert.equal(requests, 1);
  assert.deepEqual(await refreshMarketQuotes(userId, now, fetchClose), { changed: false, unavailable: 0 });
  assert.equal((await getPortfolio(userId, now, { trend: true })).gainCents, 15_000);
  assert.equal((await getNetWorth(userId, now)).holdingsCents, 75_000);
  assert.equal((await getNetWorth(other.userId, now)).holdingsCents, 60_000);
  assert.deepEqual(await listQuotes(userId), []);
  const manual = await recordQuote(userId, { instrumentId: instrument.id, asOf: "2026-11-05", unitPrice: "80" });
  assert.equal((await getPortfolio(userId, now)).holdings[0].priceSource, "MANUAL");
  assert.equal((await getNetWorth(userId, now)).holdingsCents, 80_000);
  await deleteQuote(userId, manual.id);
  assert.equal((await getPortfolio(userId, now)).holdings[0].priceSource, "MARKET");
  await rejects(linkInstrumentMarket(other.userId, instrument.id, { symbol: null }), 404);
  await linkInstrumentMarket(userId, instrument.id, { symbol: null });
  assert.equal((await listInstruments(userId)).find(({ id }) => id === instrument.id)?.market, null);
  assert.equal((await getNetWorth(userId, now)).holdingsCents, 75_000);
});

test("investment cash plus holdings preserves net worth and void removes both effects", async () => {
  const { userId, account, instrument } = await fixture();
  await recordCheck(userId, { accountId: account.id, asOf: "2026-11-01", balanceCents: 100_000 });
  const transaction = await createTransaction(userId, buy(account.id, instrument.id));
  const worth = await getNetWorth(userId, new Date("2026-11-20T12:00:00Z"));
  assert.equal(worth.perAccount[0].balanceCents, 40_000);
  assert.equal(worth.netCents, 100_000);
  assert.equal(worth.series.at(-1)?.netCents, worth.netCents);
  await recordCheck(userId, { accountId: account.id, asOf: "2026-11-02", balanceCents: 40_000 });
  assert.equal((await getNetWorth(userId)).netCents, 100_000);
  await updateTransaction(userId, transaction.id, { voided: true });
  assert.equal((await getPortfolio(userId)).holdings.length, 0);
  assert.equal((await getNetWorth(userId)).netCents, 40_000);
  await updateTransaction(userId, transaction.id, { voided: false });
  assert.equal((await getNetWorth(userId)).netCents, 100_000);
});

test("voided transactions are deleted for good, one by one or all together; live ones and other users' rows stay", async () => {
  const [a, b] = [await fixture(), await fixture()];
  await recordCheck(a.userId, { accountId: a.account.id, asOf: "2026-11-01", balanceCents: 100_000 });
  const [one, two, live] = [
    await createTransaction(a.userId, buy(a.account.id, a.instrument.id, { quantity: "1", amountCents: 6_000 })),
    await createTransaction(a.userId, buy(a.account.id, a.instrument.id, { quantity: "2", amountCents: 12_000, tradeDate: "2026-11-03" })),
    await createTransaction(a.userId, buy(a.account.id, a.instrument.id, { quantity: "3", amountCents: 18_000, tradeDate: "2026-11-04" })),
  ];
  const other = await createTransaction(b.userId, buy(b.account.id, b.instrument.id));
  await updateTransaction(b.userId, other.id, { voided: true });
  const today = new Date("2026-11-20T12:00:00Z");

  await rejects(deleteTransaction(a.userId, live.id), 409, "not_voided");
  await updateTransaction(a.userId, one.id, { voided: true });
  await updateTransaction(a.userId, two.id, { voided: true });
  assert.equal(await countVoidedTransactions(a.userId), 2);
  const before = await getNetWorth(a.userId, today);

  await rejects(deleteTransaction(b.userId, one.id), 404);
  assert.equal(await countVoidedTransactions(a.userId), 2, "another user cannot delete it");
  await deleteTransaction(a.userId, one.id);
  await rejects(deleteTransaction(a.userId, one.id), 404);
  assert.deepEqual((await listTransactions(a.userId)).map((row) => row.id).sort(), [live.id, two.id].sort());
  assert.deepEqual(await purgeVoidedTransactions(a.userId), { deleted: 1 });
  assert.deepEqual(await purgeVoidedTransactions(a.userId), { deleted: 0 });
  assert.deepEqual((await listTransactions(a.userId)).map((row) => row.id), [live.id], "the live transaction stays");
  assert.equal((await getNetWorth(a.userId, today)).netCents, before.netCents, "a voided row was already out of every figure");
  assert.equal((await listTransactions(b.userId))[0]?.voided, true, "another user's voided transaction stays");
});

test("a settlement account pays for purchases and receives income: net worth is unchanged, the cash moves", async () => {
  const { userId, account, instrument } = await fixture();
  const bank = await createAccount(userId, { name: "Synthetic bank", type: "SAVINGS" });
  await recordCheck(userId, { accountId: bank.id, asOf: "2026-11-01", balanceCents: 100_000 });
  await createTransaction(userId, buy(account.id, instrument.id, { quantity: "10", amountCents: 60_000, feesCents: 100 }));
  await createTransaction(userId, { accountId: account.id, instrumentId: instrument.id, type: "DIVIDEND", tradeDate: "2026-11-10", amountCents: 1_000, feesCents: 0, taxWithheldCents: 260 });
  const today = new Date("2026-11-20T12:00:00Z");
  const cash = (worth: Awaited<ReturnType<typeof getNetWorth>>, id: string) => worth.perAccount.find((row) => row.id === id)!;

  const own = await getNetWorth(userId, today);
  assert.deepEqual([cash(own, account.id).balanceCents, cash(own, bank.id).balanceCents], [-59_360, 100_000]);
  await updateAccount(userId, account.id, { settlementAccountId: bank.id });
  const settled = await getNetWorth(userId, today);
  assert.deepEqual([cash(settled, account.id).balanceCents, cash(settled, bank.id).balanceCents], [0, 40_640]);
  assert.equal(cash(settled, account.id).settlementAccountId, bank.id);
  assert.equal(cash(settled, account.id).holdingsCents, cash(own, account.id).holdingsCents, "the securities stay on the broker");
  assert.equal(settled.netCents, own.netCents, "the same money, booked where it really moved");
  assert.equal(settled.series.at(-1)?.netCents, settled.netCents);
  // Back to its own cash: the effects return to the broker.
  await updateAccount(userId, account.id, { settlementAccountId: null });
  assert.equal(cash(await getNetWorth(userId, today), account.id).balanceCents, -59_360);
});

test("concurrent sells replay under locks: only one sell of six from ten succeeds", async () => {
  const { userId, account, instrument } = await fixture();
  await createTransaction(userId, buy(account.id, instrument.id));
  const results = await Promise.allSettled([1, 2].map(() => createTransaction(userId, buy(account.id, instrument.id, { type: "SELL", quantity: "6", tradeDate: "2026-11-03" }))));
  assert.equal(results.filter((row) => row.status === "fulfilled").length, 1);
  const failure = results.find((row) => row.status === "rejected")!;
  assert.equal(failure.reason.status, 422);
  assert.equal(failure.reason.code, "negative_position");
});

test("void, backdated edit, reassignment and restore cannot make a later position negative", async () => {
  const { userId, account, instrument } = await fixture();
  const row = await createTransaction(userId, buy(account.id, instrument.id));
  await createTransaction(userId, buy(account.id, instrument.id, { type: "SELL", quantity: "6", tradeDate: "2026-11-03" }));
  await rejects(updateTransaction(userId, row.id, { voided: true }), 422, "negative_position");
  await rejects(updateTransaction(userId, row.id, { tradeDate: "2026-11-04" }), 422, "negative_position");
  const other = await createInstrument(userId, { name: "Other synthetic", kind: "BOND" });
  await rejects(updateTransaction(userId, row.id, { instrumentId: other.id }), 422, "negative_position");
  const sell = await createTransaction(userId, buy(account.id, instrument.id, { type: "SELL", quantity: "4", tradeDate: "2026-11-04" }));
  await updateTransaction(userId, sell.id, { voided: true });
  await updateTransaction(userId, row.id, { quantity: "6" });
  await rejects(updateTransaction(userId, sell.id, { voided: false }), 422, "negative_position");
});

test("ownership, incompatible account types and runtime privileges are enforced", async () => {
  const a = await fixture(), b = await fixture();
  assert.equal((await listInstruments(a.userId)).length, 1);
  await rejects(createTransaction(a.userId, buy(b.account.id, a.instrument.id)), 422);
  await rejects(createTransaction(a.userId, buy(a.account.id, b.instrument.id)), 422);
  const pension = await createAccount(a.userId, { name: "Synthetic pension", type: "PENSION" });
  await rejects(createTransaction(a.userId, buy(pension.id, a.instrument.id)), 422, "validation");
  await recordCheck(a.userId, { accountId: pension.id, asOf: "2026-11-01", balanceCents: 900_000 });
  assert.equal((await getPortfolio(a.userId)).valueCents, 0, "a pension balance never enters portfolio value");
  const row = await createTransaction(a.userId, buy(a.account.id, a.instrument.id));
  await rejects(updateTransaction(b.userId, row.id, { voided: true }), 404);
  await rejects(updateInstrument(b.userId, a.instrument.id, { name: "Intrusion" }), 404);
  assert.equal((await listTransactions(b.userId)).length, 0);
  await rejects(updateAccount(a.userId, a.account.id, { type: "CHECKING" }), 409, "investment_account");
  await rejects(updateAccount(a.userId, a.account.id, { type: "PENSION" }), 409, "investment_account");
  assert.equal((await listTransactions(a.userId)).length, 1);
  await updateTransaction(a.userId, row.id, { voided: true });
  await rejects(updateAccount(a.userId, a.account.id, { type: "CASH" }), 409);
  const [rights] = await db().$queryRaw<{ instrument_delete: boolean; transaction_delete: boolean; ownership_update: boolean; market_delete: boolean }[]>`
    SELECT has_table_privilege(current_user, 'stead_instruments', 'DELETE') AS instrument_delete,
      has_table_privilege(current_user, 'stead_investment_transactions', 'DELETE') AS transaction_delete,
      has_column_privilege(current_user, 'stead_investment_transactions', 'user_id', 'UPDATE') AS ownership_update,
      has_table_privilege(current_user, 'stead_market_price_quotes', 'DELETE') AS market_delete`;
  assert.deepEqual(rights, { instrument_delete: true, transaction_delete: true, ownership_update: false, market_delete: false });
  await assert.rejects(db().investmentTransaction.create({ data: { userId: a.userId, accountId: b.account.id, instrumentId: a.instrument.id, type: "DIVIDEND", tradeDate: new Date("2026-11-01"), ordinal: 1, amountCents: 1n, feesCents: 0n, taxWithheldCents: 0n } }));
  await assert.rejects(db().investmentTransaction.create({ data: { userId: a.userId, accountId: a.account.id, instrumentId: a.instrument.id, type: "COUPON", tradeDate: new Date("2026-11-01"), ordinal: 1, amountCents: 1n, feesCents: 1n, taxWithheldCents: 0n } }));
});

test("type change racing transaction create leaves a valid account relationship", async () => {
  const { userId, account, instrument } = await fixture();
  const results = await Promise.allSettled([
    createTransaction(userId, buy(account.id, instrument.id)),
    updateAccount(userId, account.id, { type: "CHECKING" }),
  ]);
  assert.equal(results.filter((row) => row.status === "fulfilled").length, 1);
  const stored = await db().account.findUniqueOrThrow({ where: { userId_id: { userId, id: account.id } } });
  const count = await db().investmentTransaction.count({ where: { userId, accountId: account.id } });
  assert.equal(stored.type === "BROKERAGE" ? count : 0, count);
});

test("investment account locks do not wait for in-flight movement inserts (no transfer deadlock)", async () => {
  const { userId, account, instrument } = await fixture();
  const other = await createAccount(userId, { name: "Second synthetic broker", type: "BROKERAGE" });
  await createTransaction(userId, buy(account.id, instrument.id));
  await createTransaction(userId, buy(other.id, instrument.id));
  let release!: () => void, inserted!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const ready = new Promise<void>((resolve) => { inserted = resolve; });
  // An open transaction that inserted a movement into `other` holds KEY SHARE on that account row.
  const open = db().$transaction(async (tx) => {
    const id = randomUUID();
    await tx.movement.create({ data: { id, userId, accountId: other.id, bookingDate: new Date("2026-11-03T00:00:00Z"), description: encryptText(userId, movementContext(id), "synthetic"), amountCents: 1 } });
    inserted();
    await held;
  });
  await ready;
  const quote = recordQuote(userId, { instrumentId: instrument.id, asOf: "2026-11-03", unitPrice: "70" });
  const outcome = await Promise.race([quote.then(() => "done"), new Promise((resolve) => setTimeout(() => resolve("blocked"), 3000))]);
  release();
  await open;
  await quote;
  assert.equal(outcome, "done");
});

test("quotes and restored history reject values over the holding cap; decimal and income validation", async () => {
  const { userId, account, instrument } = await fixture();
  await createTransaction(userId, buy(account.id, instrument.id));
  await rejects(recordQuote(userId, { instrumentId: instrument.id, asOf: "2026-11-03", unitPrice: "1000000001" }), 422, "value_out_of_range");
  const quote = await recordQuote(userId, { instrumentId: instrument.id, asOf: "2026-11-03", unitPrice: "70" });
  assert.equal((await getPortfolio(userId)).valueCents, 70_000);
  await deleteQuote(userId, quote.id);
  assert.equal((await getPortfolio(userId)).holdings[0].noPrice, true);
  await rejects(createTransaction(userId, buy(account.id, instrument.id, { quantity: "0.00000000001" })), 422);
  await rejects(createTransaction(userId, buy(account.id, instrument.id, { type: "COUPON", quantity: null, feesCents: 1 })), 422);
  await rejects(createTransaction(userId, buy(account.id, instrument.id, { amountCents: 100_000_000_001 })), 422, "value_out_of_range");
});

test("10,000 maximum-size dividends remain exact, count voided rows, and reject transaction 10,001", async () => {
  const { userId, account, instrument } = await fixture();
  // Sequential batches stay below PostgreSQL's bind limit without adapter query queueing.
  for (let offset = 0; offset < 10_000; offset += 500) {
    await admin.investmentTransaction.createMany({ data: Array.from({ length: 500 }, (_, index) => ({
      userId, accountId: account.id, instrumentId: instrument.id, type: "DIVIDEND" as const,
      tradeDate: new Date("2026-11-02"), ordinal: offset + index + 1,
      amountCents: 100_000_000_000n, feesCents: 0n, taxWithheldCents: 0n,
    })) });
  }
  assert.deepEqual((await getPortfolio(userId, new Date("2026-11-20T12:00:00Z"))).income, { grossCents: 1_000_000_000_000_000, netCents: 1_000_000_000_000_000 });
  await rejects(createTransaction(userId, buy(account.id, instrument.id)), 422, "transaction_limit");
  const [first] = await listTransactions(userId);
  await updateTransaction(userId, first.id, { voided: true });
  await rejects(createTransaction(userId, buy(account.id, instrument.id)), 422, "transaction_limit");
});

test("new executions allocate max-plus-one ordinals including voided rows; edits explicitly reorder", async () => {
  const { userId, account, instrument } = await fixture();
  const first = await createTransaction(userId, buy(account.id, instrument.id));
  await updateTransaction(userId, first.id, { voided: true });
  const second = await createTransaction(userId, buy(account.id, instrument.id));
  assert.equal(first.ordinal, 1);
  assert.equal(second.ordinal, 2);
  await rejects(createTransaction(userId, buy(account.id, instrument.id, { ordinal: 50 })), 422, "validation");
  assert.equal((await updateTransaction(userId, second.id, { ordinal: 10 })).ordinal, 10);
  assert.equal((await createTransaction(userId, buy(account.id, instrument.id))).ordinal, 11);
});

test("instrument quota is serialized across concurrent creates and counts archived instruments", async () => {
  const { userId } = await fixture();
  await admin.instrument.createMany({ data: Array.from({ length: 998 }, (_, index) => ({ userId, name: `Synthetic ${index}`, kind: "OTHER" as const, archivedAt: new Date() })) });
  const results = await Promise.allSettled(["A", "B"].map((name) => createInstrument(userId, { name, kind: "STOCK" })));
  assert.equal(results.filter((row) => row.status === "fulfilled").length, 1);
  assert.equal(results.find((row) => row.status === "rejected")!.reason.code, "instrument_limit");
  assert.equal(await db().instrument.count({ where: { userId } }), 1000);
});

test("authenticated API maps account incompatibility to 409 and decimal limits to 422 without bigint JSON", async () => {
  const { userId, account, instrument } = await fixture();
  await createTransaction(userId, buy(account.id, instrument.id));
  const token = newToken();
  await db().session.create({ data: { userId, tokenDigest: digestToken(token)!, expiresAt: new Date(Date.now() + 60_000) } });
  const origin = process.env.APP_ORIGIN!;
  const accountHandler = api(async ({ userId, body }) => updateAccount(userId, account.id, await body()));
  const transactionHandler = api(async ({ userId, body }) => createTransaction(userId, await body()));
  const request = (body: unknown) => new NextRequest(`${origin}/api/investments/test`, {
    method: "PATCH", headers: { origin, cookie: `${sessionCookie}=${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const context = { params: Promise.resolve({}) };
  const blocked = await accountHandler(request({ type: "CASH" }), context);
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).error, "investment_account");
  const overflow = await transactionHandler(request(buy(account.id, instrument.id, { quantity: "0.00000000001" })), context);
  assert.equal(overflow.status, 422);
  assert.equal((await overflow.json()).error, "value_out_of_range");
  const valid = await transactionHandler(request(buy(account.id, instrument.id)), context);
  assert.equal(valid.status, 200);
  assert.equal(typeof (await valid.json()).amountCents, "number");
});

test("quote ownership, raw amount constraints, kind-based historical estimates and restore valuation are protected", async () => {
  const a = await fixture(), b = await fixture();
  const row = await createTransaction(a.userId, buy(a.account.id, a.instrument.id, { quantity: "1000000000000", amountCents: 1 }));
  await recordQuote(a.userId, { instrumentId: a.instrument.id, asOf: "2026-11-02", unitPrice: "0.01" });
  await updateTransaction(a.userId, row.id, { voided: true });
  const quote = await recordQuote(a.userId, { instrumentId: a.instrument.id, asOf: "2026-11-02", unitPrice: "0.02" });
  await rejects(updateTransaction(a.userId, row.id, { voided: false }), 422, "value_out_of_range");
  await rejects(deleteQuote(b.userId, quote.id), 404);
  await rejects(recordQuote(b.userId, { instrumentId: a.instrument.id, asOf: "2026-11-02", unitPrice: "1" }), 404);
  const trade = { userId: b.userId, accountId: b.account.id, instrumentId: b.instrument.id, type: "BUY" as const, tradeDate: new Date("2026-11-01"), ordinal: 1, quantity: "1", amountCents: 100_000_000_001n, feesCents: 0n, taxWithheldCents: 0n };
  await assert.rejects(db().investmentTransaction.create({ data: trade }));
  await createTransaction(b.userId, buy(b.account.id, b.instrument.id, { quantity: "1", amountCents: 1000 }));
  await createTransaction(b.userId, buy(b.account.id, b.instrument.id, { type: "SELL", tradeDate: "2026-11-03", quantity: "1", amountCents: 2000 }));
  assert.equal((await getPortfolio(b.userId)).tax[0].taxCents, 260);
  await updateInstrument(b.userId, b.instrument.id, { kind: "IT_GOV_BOND" });
  assert.equal((await getPortfolio(b.userId)).tax[0].taxCents, 125);
});

test("deductions never exceed the gross amount, in the service and in the database", async () => {
  const { userId, account, instrument } = await fixture();
  const income = (extra: object) => buy(account.id, instrument.id, { type: "DIVIDEND", quantity: null, amountCents: 1_000, ...extra });
  await rejects(createTransaction(userId, income({ taxWithheldCents: 5_000 })), 422, "validation");
  await rejects(createTransaction(userId, buy(account.id, instrument.id, { type: "SELL", amountCents: 100, feesCents: 60, taxWithheldCents: 60 })), 422, "validation");
  await createTransaction(userId, income({ taxWithheldCents: 1_000 }));
  await createTransaction(userId, buy(account.id, instrument.id));
  await createTransaction(userId, buy(account.id, instrument.id, { type: "SELL", quantity: "1", amountCents: 100, feesCents: 40, taxWithheldCents: 60 }));
  // Raw inserts bypass the service: only the CHECK constraints can refuse them. `ok` is the positive control.
  const raw = (type: string, quantity: string | null, fees: number, tax: number) => admin.$executeRaw`
    INSERT INTO stead_investment_transactions (transaction_id, user_id, account_id, instrument_id, type, trade_date, ordinal, quantity, amount_cents, fees_cents, tax_withheld_cents)
    VALUES (gen_random_uuid(), ${userId}::uuid, ${account.id}::uuid, ${instrument.id}::uuid, ${type}::stead_investment_transaction_type, DATE '2026-11-05', 99, ${quantity}::numeric, 100, ${fees}, ${tax})`;
  await raw("DIVIDEND", null, 0, 100);
  await raw("SELL", "1", 40, 60);
  await assert.rejects(raw("DIVIDEND", null, 0, 101), /stead_investment_transactions_income_tax_check/);
  await assert.rejects(raw("SELL", "1", 60, 60), /stead_investment_transactions_sell_deductions_check/);
});

test("moving a transaction to another date or instrument puts it last unless an ordinal is given; DTOs omit internal columns", async () => {
  const { userId, account, instrument } = await fixture();
  const other = await createInstrument(userId, { name: "Second synthetic ETF", kind: "ETF" });
  assert.deepEqual(Object.keys(other).sort(), ["archived", "id", "isin", "kind", "market", "name", "symbol"]);
  assert.equal("userId" in (await updateInstrument(userId, other.id, { symbol: "SYN" })), false);
  const first = await createTransaction(userId, buy(account.id, instrument.id));
  await createTransaction(userId, buy(account.id, instrument.id, { tradeDate: "2026-11-03" }));
  const moved = await updateTransaction(userId, first.id, { tradeDate: "2026-11-03" });
  assert.equal(moved.ordinal, 2);
  const reassigned = await updateTransaction(userId, first.id, { instrumentId: other.id });
  assert.equal(reassigned.ordinal, 1);
  assert.equal((await updateTransaction(userId, first.id, { amountCents: 61_000 })).ordinal, 1);
  const quote = await recordQuote(userId, { instrumentId: instrument.id, asOf: "2026-11-10", unitPrice: "1.5" });
  assert.deepEqual(Object.keys(quote).sort(), ["asOf", "id", "instrumentId", "unitPrice"]);
  assert.equal("userId" in (await listQuotes(userId))[0], false);
});

test("net worth exposes holdings so account rows plus holdings add up to the total", async () => {
  const { userId, account, instrument } = await fixture();
  await recordCheck(userId, { accountId: account.id, asOf: "2026-11-01", balanceCents: 100_000 });
  await createTransaction(userId, buy(account.id, instrument.id));
  const worth = await getNetWorth(userId, new Date("2026-11-20T12:00:00Z"));
  assert.equal(worth.holdingsCents, 60_000);
  assert.equal(worth.perAccount[0].balanceCents + worth.holdingsCents, worth.netCents);
});

test("deleting a position removes its transactions and prices, restores the cash effect, and never touches other data or other users", async () => {
  const { userId, account, instrument } = await fixture();
  const keep = await createInstrument(userId, { name: "Kept synthetic ETF", kind: "ETF" });
  await recordCheck(userId, { accountId: account.id, asOf: "2026-11-01", balanceCents: 100_000 });
  await createTransaction(userId, buy(account.id, instrument.id));
  const voided = await createTransaction(userId, buy(account.id, instrument.id, { tradeDate: "2026-11-03" }));
  await updateTransaction(userId, voided.id, { voided: true });
  await recordQuote(userId, { instrumentId: instrument.id, asOf: "2026-11-10", unitPrice: "6" });
  await createTransaction(userId, buy(account.id, keep.id, { amountCents: 10_000, quantity: "1" }));
  const stranger = await fixture();
  await createTransaction(stranger.userId, buy(stranger.account.id, stranger.instrument.id));
  await recordQuote(stranger.userId, { instrumentId: stranger.instrument.id, asOf: "2026-11-10", unitPrice: "6" });
  const now = new Date("2026-11-20T12:00:00Z");
  assert.equal((await getNetWorth(userId, now)).perAccount[0].balanceCents, 30_000);

  // Another user's id is a 404 and removes nothing, even though the instrument id exists.
  await rejects(deleteInstrument(stranger.userId, instrument.id), 404);
  await rejects(deleteInstrument(userId, stranger.instrument.id), 404);
  assert.equal(await admin.instrument.count({ where: { id: instrument.id } }), 1);
  assert.equal(await admin.investmentTransaction.count({ where: { instrumentId: instrument.id } }), 2);

  assert.deepEqual(await deleteInstrument(userId, instrument.id), { transactions: 2, quotes: 1 });
  assert.equal(await admin.instrument.count({ where: { id: instrument.id } }), 0);
  assert.equal(await admin.investmentTransaction.count({ where: { instrumentId: instrument.id } }), 0);
  assert.equal(await admin.priceQuote.count({ where: { instrumentId: instrument.id } }), 0);
  assert.deepEqual((await listInstruments(userId)).map((row) => row.id), [keep.id]);
  assert.equal((await listTransactions(userId)).length, 1);
  // The 60 000 cents paid for the deleted buy come back to the account; the kept buy still costs 10 000.
  assert.equal((await getNetWorth(userId, now)).perAccount[0].balanceCents, 90_000);
  // The other user's position is untouched.
  assert.equal((await listTransactions(stranger.userId)).length, 1);
  assert.equal((await listQuotes(stranger.userId)).length, 1);
  assert.equal((await listInstruments(stranger.userId)).length, 1);
  await rejects(deleteInstrument(userId, instrument.id), 404);
});
