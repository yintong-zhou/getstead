import { api } from "@/server/cash-flow/http";
import { setApiEnabled } from "@/server/automation/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = api(async ({ userId, body }) => setApiEnabled(userId, await body()));
