import { api } from "@/server/cash-flow/http";
import { paramId } from "@/server/cash-flow/validate";
import { revokeToken, setTokenSuspended } from "@/server/automation/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = api<{ id: string }>(async ({ userId, params, body }) => setTokenSuspended(userId, paramId(params.id), await body()));
export const DELETE = api<{ id: string }>(({ userId, params }) => revokeToken(userId, paramId(params.id)));
