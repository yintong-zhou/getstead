// Route-handler wrapper for /api/automation. The only credential is an `Authorization: Bearer gst_…`
// header: cookies are never read, so a browser cannot be tricked into calling these routes and no
// Origin check is needed. No CORS headers are sent, since Shortcuts and scripts are not browsers.

import { NextResponse, type NextRequest } from "next/server.js";
import { readAuthBody } from "../auth/http.ts";
import { recordEvent } from "../admin/logs.ts";
import { ApiError } from "../cash-flow/errors.ts";
import { failure, json } from "../cash-flow/http.ts";
import { reserveAttempt } from "../auth/limits.ts";
import { authenticateToken, bearerDigest } from "./tokens.ts";

/** The limiter window in server/auth/limits.ts. */
const WINDOW_SECONDS = 15 * 60;

type Context = { userId: string; body: () => Promise<Record<string, unknown>> };

/** `limit`: the per-token budget for this route (see LIMITS in server/auth/limits.ts), so a leaked token cannot flood the register. */
export function automation(handler: (context: Context) => Promise<unknown>, options: { limit: "automove" | "autocat"; status?: number }) {
  return async (request: NextRequest): Promise<NextResponse> => {
    let userId: string | undefined;
    try {
      const header = request.headers.get("authorization");
      userId = await authenticateToken(header) ?? undefined;
      if (!userId) {
        await recordEvent({ kind: "SECURITY", code: "automation_token_invalid", route: request.nextUrl.pathname, method: request.method }, 10 * 60_000);
        const response = json({ error: "unauthenticated" }, 401);
        response.headers.set("WWW-Authenticate", "Bearer");
        return response;
      }
      if (!await reserveAttempt(options.limit, bearerDigest(header)!.toString("hex"))) {
        await recordEvent({ kind: "SECURITY", code: "automation_rate_limited", route: request.nextUrl.pathname, method: request.method, userId }, WINDOW_SECONDS * 1_000);
        const response = json({ error: "limited" }, 429);
        // ponytail: the full window is an upper bound; return the row's window_until if clients ever need precision.
        response.headers.set("Retry-After", String(WINDOW_SECONDS));
        return response;
      }
      const result = await handler({
        userId,
        body: async () => {
          const body = await readAuthBody(request, 16_384);
          if (!body) throw new ApiError(400, "bad_body");
          return body;
        },
      });
      return json(result, options.status ?? 200);
    } catch (error) {
      return failure(error, request, userId);
    }
  };
}
