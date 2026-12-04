import { resetUserPassword } from "@/server/admin/users";
import { api } from "@/server/cash-flow/http";
import { paramId } from "@/server/cash-flow/validate";
import { securityAlert } from "@/server/notify/alerts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The notice email runs after the response (up to two 30 s attempts) and counts against the function time.
export const maxDuration = 60;

export const POST = api<{ id: string }>(async ({ userId, params, request }) => {
  const targetId = paramId(params.id);
  const result = await resetUserPassword(userId, targetId);
  // The user is told their password changed; the language follows the admin's page (none is stored per user).
  securityAlert(targetId, "password-changed", request);
  return result;
}, { admin: true });
