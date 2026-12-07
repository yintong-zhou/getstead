import { api } from "@/server/cash-flow/http";
import { createToken, listTokens } from "@/server/automation/tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = api(({ userId }) => listTokens(userId));
export const POST = api(async ({ userId, body }) => createToken(userId, await body()), { status: 201 });
