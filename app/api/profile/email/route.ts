import { api } from "@/server/cash-flow/http";
import { securityAlert } from "@/server/notify/alerts";
import { changeEmail } from "@/server/profile/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The notice email runs after the response (up to two 30 s attempts) and counts against the function time.
export const maxDuration = 60;

export const POST = api(async ({ userId, body, request }) => {
  const { previousEmail, ...result } = await changeEmail(userId, await body());
  // The old address is told, so a takeover that swaps the email does not go unnoticed.
  if (previousEmail) securityAlert(userId, "email-changed", request, previousEmail);
  return result;
}, { shared: true });
