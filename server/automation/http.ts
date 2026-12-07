// Route-handler wrapper for /api/automation. The only credential is an `Authorization: Bearer gst_…`
// header: cookies are never read, so a browser cannot be tricked into calling these routes and no
// Origin check is needed. No CORS headers are sent, since Shortcuts and scripts are not browsers.
// Every request by a known token lands in the owner's API log (server/automation/requests.ts).

import { NextResponse, type NextRequest } from "next/server.js";
import { readAuthBody } from "../auth/http.ts";
import { recordEvent } from "../admin/logs.ts";
import { ApiError } from "../cash-flow/errors.ts";
import { failure, json } from "../cash-flow/http.ts";
import { reserveAttempt } from "../auth/limits.ts";
import { db } from "../auth/database.ts";
import { recordRequest } from "./requests.ts";
import { authenticateToken, bearerDigest } from "./tokens.ts";

/** The limiter window in server/auth/limits.ts. */
const WINDOW_SECONDS = 15 * 60;

/** What a handler tells the log about its result: the movement it created or found, and a code such as "duplicate". */
export type Note = { movementId?: string | null; code?: string | null };
type Context = { userId: string; body: () => Promise<Record<string, unknown>>; note: (note: Note) => void };

const REFUSAL_STATUS = { api_disabled: 403, token_suspended: 403, token_expired: 401 } as const;

/** `limit`: the per-token budget for this route (see LIMITS in server/auth/limits.ts), so a leaked token cannot flood the register. */
export function automation(handler: (context: Context) => Promise<unknown>, options: { limit: "automove" | "autocat"; status?: number }) {
  return async (request: NextRequest): Promise<NextResponse> => {
    const started = performance.now();
    const route = request.nextUrl.pathname;
    const header = request.headers.get("authorization");
    let token;
    try {
      token = await authenticateToken(header);
    } catch (error) {
      return failure(error, request, undefined);
    }
    if (!token) {
      await recordEvent({ kind: "SECURITY", code: "automation_token_invalid", route, method: request.method }, 10 * 60_000);
      const response = json({ error: "unauthenticated" }, 401);
      response.headers.set("WWW-Authenticate", "Bearer");
      return response;
    }
    const { userId } = token;
    const note: Note = {};
    const log = (response: NextResponse, code: string | null) => recordRequest({
      userId, tokenId: token.tokenId, tokenLabel: token.label, method: request.method, route,
      status: response.status, code: note.code ?? code, durationMs: performance.now() - started, movementId: note.movementId,
    });

    let response: NextResponse;
    let code: string | null = null;
    try {
      if (!await reserveAttempt(options.limit, bearerDigest(header)!.toString("hex"))) {
        await recordEvent({ kind: "SECURITY", code: "automation_rate_limited", route, method: request.method, userId }, WINDOW_SECONDS * 1_000);
        response = json({ error: "limited" }, 429);
        // ponytail: the full window is an upper bound; return the row's window_until if clients ever need precision.
        response.headers.set("Retry-After", String(WINDOW_SECONDS));
        // One 429 row per token per window: a leaked token hammering the limit cannot grow the log.
        const logged = await db().automationRequest.findFirst({
          where: { userId, tokenId: token.tokenId, status: 429, createdAt: { gte: new Date(Date.now() - WINDOW_SECONDS * 1_000) } },
          select: { id: true },
        }).catch(() => null);
        if (!logged) await log(response, "limited");
        return response;
      }
      if (token.refusal) {
        code = token.refusal;
        response = json({ error: token.refusal }, REFUSAL_STATUS[token.refusal]);
        if (token.refusal === "token_expired") response.headers.set("WWW-Authenticate", "Bearer");
      } else {
        const result = await handler({
          userId,
          body: async () => {
            const body = await readAuthBody(request, 16_384);
            if (!body) throw new ApiError(400, "bad_body");
            return body;
          },
          note: (value) => Object.assign(note, value),
        });
        response = json(result, options.status ?? 200);
      }
    } catch (error) {
      code = error instanceof ApiError ? error.code : null;
      response = await failure(error, request, userId);
    }
    await log(response, code);
    return response;
  };
}
