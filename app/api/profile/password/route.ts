import { api } from "@/server/cash-flow/http";
import { securityAlert } from "@/server/notify/alerts";
import { changePassword } from "@/server/profile/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The notice email runs after the response (up to two 30 s attempts) and counts against the function time.
export const maxDuration = 60;

export const POST = api(async ({ userId, sessionToken, body, request }) => {
  await changePassword(userId, await body(), sessionToken);
  securityAlert(userId, "password-changed", request);
}, { allowPasswordChange: true, shared: true });
