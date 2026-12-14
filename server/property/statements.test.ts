import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { MAX_STATEMENT_ITEMS } from "./statement-calc.ts";
import { deleteStatement, saveCondoCategory, saveStatement, statementPropertyId } from "./statements.ts";

const userId = randomUUID(), propertyId = randomUUID(), categoryId = randomUUID();
const statement = {
  periodStart: "2021-07-01", periodEnd: "2022-06-30", totalCents: 120_000, adjustmentCents: 10_000,
  items: [{ categoryId, amountCents: 120_000 }],
};

test("statement endpoints require a property and reject owner or property reassignment", async () => {
  assert.equal(statementPropertyId(new URLSearchParams({ propertyId })), propertyId);
  for (const query of ["", "propertyId=x"]) assert.throws(() => statementPropertyId(new URLSearchParams(query)), { status: 422 });
  await assert.rejects(saveStatement(userId, { ...statement, propertyId, userId }), { status: 422, field: "userId" });
  await assert.rejects(saveStatement(userId, { ...statement, propertyId }, randomUUID()), { status: 422, field: "propertyId" });
  await assert.rejects(saveStatement(userId, statement, randomUUID()), { status: 422, field: "version" });
  await assert.rejects(deleteStatement(userId, randomUUID(), {}), { status: 422, field: "version" });
  await assert.rejects(saveCondoCategory(userId, { propertyId, name: " " }), { status: 422, field: "name" });
  await assert.rejects(saveCondoCategory(userId, { propertyId, archived: true }, categoryId), { status: 422, field: "propertyId" });
});

test("the largest compact create and edit requests fit the API body budget", async () => {
  const item = () => ({ categoryId: randomUUID(), amountCents: 1_000_000_000 });
  // Even an upper bound using the maximum width of every integer must fit.
  const body = { ...statement, totalCents: 1_000_000_000, adjustmentCents: -1_000_000_000,
    items: Array.from({ length: MAX_STATEMENT_ITEMS }, item) };
  for (const extra of [{ propertyId }, { version: "a".repeat(64) }]) {
    assert.ok(Buffer.byteLength(JSON.stringify({ ...body, ...extra })) <= 16_384);
  }
  await assert.rejects(saveStatement(userId, { ...body, propertyId, items: [...body.items, item()] }),
    { status: 422, code: "statement_item_limit" });
});

test("a statement needs whole past months, exact integer cents and an explicit, balanced breakdown", async () => {
  for (const patch of [
    { periodStart: "2021-07-02" }, { periodEnd: "2022-06-29" }, { periodEnd: "2021-06-30" },
    { totalCents: 0 }, { adjustmentCents: 0.1 }, { adjustmentCents: -1_000_000_001 },
    { items: undefined }, { items: [null] }, { items: [{ categoryId, amountCents: 120_000, userId }] },
    { items: [{ categoryId, amountCents: 119_999 }] },
    { items: [{ categoryId, amountCents: 60_000 }, { categoryId, amountCents: 60_000 }] },
  ]) {
    await assert.rejects(saveStatement(userId, { ...statement, propertyId, ...patch }), { status: 422 });
  }
});
