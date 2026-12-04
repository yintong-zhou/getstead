import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { describeDevice, formatAlertTime, requestLocale } from "./alerts.ts";
import { missingNotifyConfig, NotifyError, sendEmail, type EmailRequest } from "./client.ts";

// Synthetic configuration only.
const KEY = "nf_synthetic_test_key_0123456789";
const realFetch = globalThis.fetch;
const env = { ...process.env };
const logged: string[] = [];
const realConsole = { ...console };
let calls: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  Object.assign(process.env, { NOTIFY_FLOW_URL: "https://notify.example.test", NOTIFY_FLOW_API_KEY: KEY, NOTIFY_FLOW_APP_NAME: "getstead" });
  calls = [];
  logged.length = 0;
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    console[level] = (...args: unknown[]) => { logged.push(args.map(String).join(" ")); };
  }
});
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...env };
  Object.assign(console, realConsole);
  assert.ok(logged.every((line) => !line.includes(KEY)), "the key never reaches a log");
});

/** Each call answers with the next response; an Error is thrown as a fetch failure. */
function mock(...responses: ({ status: number; body: unknown } | Error)[]) {
  globalThis.fetch = (async (url: URL, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const next = responses.shift();
    if (!next) throw new Error("unexpected call");
    if (next instanceof Error) throw next;
    return { ok: next.status >= 200 && next.status < 300, status: next.status, json: async () => next.body };
  }) as unknown as typeof fetch;
}

const request: EmailRequest = {
  template: "password-changed", to: "someone@example.test", locale: "it",
  variables: { name: "Synthetic" }, idempotencyKey: "pwchanged:u1:1",
};

async function failure(promise: Promise<unknown>) {
  const error = await promise.then(() => assert.fail("expected a failure"), (caught: unknown) => caught);
  assert.ok(error instanceof NotifyError);
  assert.ok(!error.message.includes(KEY));
  return error;
}

test("sends the contract request and returns the message id", async () => {
  mock({ status: 200, body: { id: "msg_1", status: "submitted" } });
  assert.equal(await sendEmail(request, 0), "msg_1");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://notify.example.test/v1/email/send");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, `Bearer ${KEY}`);
  assert.equal(headers["Idempotency-Key"], "pwchanged:u1:1");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    template: "password-changed", to: "someone@example.test", locale: "it",
    variables: { name: "Synthetic", appName: "getstead" },
  });
  assert.ok(calls[0].init.signal);
});

test("does not retry 400, 429 or 502", async () => {
  for (const [status, code] of [[400, "invalid_variables"], [429, "rate_limited"], [502, "smtp_failed"]] as const) {
    calls = [];
    mock({ status, body: { error: { code, message: "synthetic" }, id: "msg_x" } });
    const error = await failure(sendEmail(request, 0));
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    assert.equal(calls.length, 1, `${status} is sent once`);
  }
});

test("retries a timeout or a 500 once with the same idempotency key", async () => {
  mock(Object.assign(new Error("synthetic"), { name: "TimeoutError" }), { status: 200, body: { id: "msg_2" } });
  assert.equal(await sendEmail(request, 0), "msg_2");
  mock({ status: 500, body: null }, { status: 200, body: { id: "msg_3" } });
  assert.equal(await sendEmail(request, 0), "msg_3");
  const keys = calls.map((call) => (call.init.headers as Record<string, string>)["Idempotency-Key"]);
  assert.deepEqual(keys, Array(4).fill("pwchanged:u1:1"));
});

test("gives up after the one retry and reports the timeout", async () => {
  const timeout = () => Object.assign(new Error("synthetic"), { name: "TimeoutError" });
  mock(timeout(), timeout());
  const error = await failure(sendEmail(request, 0));
  assert.equal(error.code, "timeout");
  assert.equal(calls.length, 2);
});

test("refuses to send without a valid configuration and names only the variables", async () => {
  delete process.env.NOTIFY_FLOW_API_KEY;
  process.env.NOTIFY_FLOW_URL = "http://notify.example.test";
  assert.deepEqual(missingNotifyConfig(), ["NOTIFY_FLOW_URL", "NOTIFY_FLOW_API_KEY"]);
  mock();
  assert.equal((await failure(sendEmail(request, 0))).code, "not_configured");
  assert.equal(calls.length, 0);
});

test("alert helpers: locale from the referer, readable device, Rome time", () => {
  const headers = (referer: string) => new Headers({ referer });
  assert.equal(requestLocale(headers("https://app.example.test/it/login")), "it");
  assert.equal(requestLocale(headers("https://app.example.test/en/profile")), "en");
  assert.equal(requestLocale(new Headers()), "en");
  const edge = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0";
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  assert.equal(describeDevice(edge, "en"), "Edge, Windows");
  assert.equal(describeDevice(iphone, "en"), "Safari, iOS");
  assert.equal(describeDevice(null, "it"), "Dispositivo sconosciuto");
  assert.match(formatAlertTime(new Date("2026-12-04T12:30:00Z"), "it"), /4 dicembre 2026.*13:30/);
});
