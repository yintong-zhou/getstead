import type { NextRequest } from "next/server";
import { authResponse, challengeCookie, readAuthBody, sameOrigin, sessionCookie, writeAuthCookie } from "@/server/auth/http";
import { validTotpCode } from "@/server/auth/inputs";
import { SESSION_COOKIE_MAX_AGE_S, verifyMfa } from "@/server/auth/service";
import { recordEvent } from "@/server/admin/logs";
import { securityAlert } from "@/server/notify/alerts";

export const runtime = "nodejs";
// The sign-in email runs after the response (up to two 30 s attempts) and counts against the function time.
export const maxDuration = 60;

export function POST(request: NextRequest) {
  return sameOrigin(request, async (secure) => {
    const code = (await readAuthBody(request))?.code;
    if (!validTotpCode(code)) return authResponse(400);

    const result = await verifyMfa(request.cookies.get(challengeCookie)?.value, code);
    if (result.status === "limited") {
      await recordEvent({ kind: "SECURITY", code: "mfa_limited", route: "/api/auth/mfa", method: "POST", userId: result.userId }, 15 * 60_000);
    }
    if (result.status !== "ok") {
      const statuses = { limited: 429, expired: 410, invalid: 401 };
      return authResponse(statuses[result.status]);
    }

    const response = authResponse(204);
    writeAuthCookie(response, challengeCookie, "", 0, secure);
    writeAuthCookie(response, sessionCookie, result.token, SESSION_COOKIE_MAX_AGE_S, secure);
    securityAlert(result.userId, "login", request);
    return response;
  });
}
