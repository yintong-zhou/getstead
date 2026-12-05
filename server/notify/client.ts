// Client for the owner's own notify-flow deployment (transactional email over SMTP, on Cloudflare Workers).
// Server only: the API key never reaches client code. Nothing here logs; callers log only the returned id
// or the error code, never the variables (they can hold IPs or links), the recipient or the key.

export type NotifyLocale = "en" | "it" | "pt-BR";

export type EmailRequest = {
  template: string;
  to: string;
  locale: NotifyLocale;
  /** Strings only, exactly the variables the template declares; `appName` is added here. */
  variables: Record<string, string>;
  /** 1-255 characters, built from stable ids of the user action, so a retry is sent at most once. */
  idempotencyKey: string;
};

/** `status` is 0 when no HTTP answer arrived (timeout, network) or the client is not configured. */
export class NotifyError extends Error {
  override name = "NotifyError";
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(`notify-flow request failed: ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

const CONFIG = ["NOTIFY_FLOW_URL", "NOTIFY_FLOW_API_KEY", "NOTIFY_FLOW_APP_NAME"] as const;
// The service retries the SMTP send before answering, so it needs a generous timeout.
const TIMEOUT_MS = 30_000;

function validBase(value: string) {
  const url = URL.parse(value);
  const loopback = ["127.0.0.1", "[::1]", "localhost"].includes(url?.hostname ?? "");
  return url?.protocol === "https:" || (url?.protocol === "http:" && loopback);
}

/** Names (never values) of the variables that are missing or invalid. Empty means ready to send. */
export function missingNotifyConfig() {
  return CONFIG.filter((name) => {
    const value = process.env[name];
    return !value || (name === "NOTIFY_FLOW_URL" && !validBase(value));
  });
}

async function post({ template, to, locale, variables, idempotencyKey }: EmailRequest) {
  // sendEmail checked these with missingNotifyConfig() first.
  const env = process.env as Record<(typeof CONFIG)[number], string> & NodeJS.ProcessEnv;
  let response: Response;
  try {
    response = await fetch(new URL("/v1/email/send", env.NOTIFY_FLOW_URL), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.NOTIFY_FLOW_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ template, to, locale, variables: { ...variables, appName: env.NOTIFY_FLOW_APP_NAME } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new NotifyError(0, error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network_error");
  }
  const body = await response.json().catch(() => null) as { id?: unknown; error?: { code?: unknown } } | null;
  if (response.ok && typeof body?.id === "string") return body.id;
  const code = body?.error?.code;
  throw new NotifyError(response.status, typeof code === "string" ? code : "unexpected_response");
}

/** Worth sending again with the same key: no answer (timeout, network) or a 5xx other than smtp_failed. */
function retryable(error: unknown) {
  return error instanceof NotifyError && (error.status === 0 || (error.status >= 500 && error.status !== 502));
}

/**
 * Sends one email and returns notify-flow's message id (`submitted` means the SMTP server accepted it).
 * A timeout, network error or 500 is retried once with the SAME Idempotency-Key. 4xx and 502 smtp_failed are not.
 * ponytail: 429 is not retried; its usual cause is 5 emails/hour per recipient and template, which a retry after
 * 60 s would hit again. Fine for best-effort security notices; queue it if a flow must never drop an email.
 */
export async function sendEmail(request: EmailRequest, retryDelayMs = 2_000): Promise<string> {
  if (missingNotifyConfig().length) throw new NotifyError(0, "not_configured");
  try {
    return await post(request);
  } catch (error) {
    if (!retryable(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    return post(request);
  }
}
