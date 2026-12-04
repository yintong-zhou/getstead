import { api } from "@/server/cash-flow/http";
import { securityAlert } from "@/server/notify/alerts";
import { updateTotp } from "@/server/profile/service";

export const runtime = "nodejs";
// The notice email runs after the response (up to two 30 s attempts) and counts against the function time.
export const maxDuration = 60;

export const POST = api(async ({ userId, sessionToken, body, request }) => {
  const result = await updateTotp(userId, sessionToken, await body());
  // "begin" only starts enrollment; the notice goes out when two-step verification is actually turned on or off.
  if ("totpEnabled" in result) securityAlert(userId, result.totpEnabled ? "totp-enabled" : "totp-disabled", request);
  return result;
}, { shared: true });
