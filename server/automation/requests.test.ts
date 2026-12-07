import assert from "node:assert/strict";
import test from "node:test";
import { apiExportHref, apiHref, apiParams, outcomeOf, parseApiQuery } from "./query.ts";
import { centsText, csvCell, fillDays, romeDayStart } from "./requests.ts";
import { tokenRefusal } from "./tokens.ts";

const id = "11111111-1111-4111-8111-111111111111";

test("log filters are sanitised from the URL and round-trip through links", () => {
  assert.deepEqual(parseApiQuery({}), { q: "", token: "", route: "all", outcome: "all", from: "", to: "", page: 1 });
  const query = parseApiQuery({ q: "  iPhone ", token: id.toUpperCase(), route: "movements", outcome: "duplicate", from: "2026-12-01", to: "2026-12-07", page: "3" });
  assert.deepEqual(query, { q: "iPhone", token: id, route: "movements", outcome: "duplicate", from: "2026-12-01", to: "2026-12-07", page: 3 });
  assert.equal(parseApiQuery({ q: "x".repeat(60) }).q.length, 40);
  assert.deepEqual(parseApiQuery(Object.fromEntries(apiParams(query))), query);
  assert.deepEqual(parseApiQuery({ token: "x'; drop", route: "admin", outcome: "evil", from: "2026-13-45", page: "0" }),
    { q: "", token: "", route: "all", outcome: "all", from: "", to: "", page: 1 });
  assert.deepEqual(parseApiQuery({ token: [id, id], page: ["2"] }).token, "", "repeated parameters are ignored");
  assert.equal(apiHref("it", { outcome: "ok", page: 1 }), "/it/profile/settings/api/requests?outcome=ok");
  assert.equal(apiExportHref({ ...query }), `/api/cash-flow/automation-requests/export?q=iPhone&token=${id}&route=movements&outcome=duplicate&from=2026-12-01&to=2026-12-07`, "export drops paging");
});

test("outcomes: limits, server errors, refusals, duplicates, success", () => {
  assert.equal(outcomeOf(201, null), "ok");
  assert.equal(outcomeOf(200, null), "ok");
  assert.equal(outcomeOf(201, "duplicate"), "duplicate");
  assert.equal(outcomeOf(422, "validation"), "refused");
  assert.equal(outcomeOf(403, "api_disabled"), "refused");
  assert.equal(outcomeOf(429, "limited"), "limited");
  assert.equal(outcomeOf(500, null), "error");
});

test("a token is refused while the API is off, while paused, and after its expiry", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const token = { apiEnabled: true, suspendedAt: null, expiresAt: null };
  assert.equal(tokenRefusal(token, now), null);
  assert.equal(tokenRefusal({ ...token, apiEnabled: false, suspendedAt: now }, now), "api_disabled", "the switch wins");
  assert.equal(tokenRefusal({ ...token, suspendedAt: now }, now), "token_suspended");
  assert.equal(tokenRefusal({ ...token, expiresAt: now }, now), "token_expired");
  assert.equal(tokenRefusal({ ...token, expiresAt: new Date(now.getTime() + 1) }, now), null);
});

test("days are filled with zeros and end today", () => {
  const days = fillDays([{ date: "2026-12-06", ok: 3, failed: 1 }, { date: "2026-11-01", ok: 9, failed: 9 }], "2026-12-07", 3);
  assert.deepEqual(days, [
    { date: "2026-12-05", ok: 0, failed: 0 }, { date: "2026-12-06", ok: 3, failed: 1 }, { date: "2026-12-07", ok: 0, failed: 0 },
  ]);
  assert.equal(fillDays([], "2026-03-01", 30).length, 30);
});

test("Rome days start at local midnight, summer and winter", () => {
  assert.equal(romeDayStart("2026-01-15").toISOString(), "2026-01-14T23:00:00.000Z");
  assert.equal(romeDayStart("2026-07-15").toISOString(), "2026-07-14T22:00:00.000Z");
  assert.equal(romeDayStart("2026-03-29").toISOString(), "2026-03-28T23:00:00.000Z", "DST starts later that night");
  assert.equal(romeDayStart("2026-10-25").toISOString(), "2026-10-24T22:00:00.000Z", "DST ends later that night");
});

test("CSV cells: formulas are neutralised, separators quoted, amounts exact", () => {
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  for (const start of ["+", "-", "@", "\t"]) assert.ok(csvCell(`${start}1`).replace(/^"/, "").startsWith("'"), start);
  assert.equal(csvCell("Coffee, bar"), "\"Coffee, bar\"");
  assert.equal(csvCell("line\nbreak"), "\"line\nbreak\"");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(201), "201");
  assert.equal(csvCell(false), "false");
  assert.equal(centsText(-1_250), "-12.50");
  assert.equal(centsText(5), "0.05");
  assert.equal(centsText(-7), "-0.07");
  assert.equal(centsText(1_000_000_000), "10000000.00");
});
