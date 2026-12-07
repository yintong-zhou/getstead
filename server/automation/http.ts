// Route-handler wrapper for /api/automation. The only credential is an `Authorization: Bearer gst_…`
// header: cookies are never read, so a browser cannot be tricked into calling these routes and no
// Origin check is needed. No CORS headers are sent, since Shortcuts and scripts are not browsers.

import { NextResponse, type NextRequest } from "next/server.js";
import { readAuthBody } from "../auth/http.ts";
import { recordEvent } from "../admin/logs.ts";
import { ApiError } from "../cash-flow/errors.ts";
import { failure, json } from "../cash-flow/http.ts";
import { authenticateToken } from "./tokens.ts";

type Context = { userId: string; body: () => Promise<Record<string, unknown>> };

export function automation(handler: (context: Context) => Promise<unknown>, options: { status?: number } = {}) {
  return async (request: NextRequest): Promise<NextResponse> => {
    let userId: string | undefined;
    try {
      userId = await authenticateToken(request.headers.get("authorization")) ?? undefined;
      if (!userId) {
        await recordEvent({ kind: "SECURITY", code: "automation_token_invalid", route: request.nextUrl.pathname, method: request.method }, 10 * 60_000);
        const response = json({ error: "unauthenticated" }, 401);
        response.headers.set("WWW-Authenticate", "Bearer");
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
