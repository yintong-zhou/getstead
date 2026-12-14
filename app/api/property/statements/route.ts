import { api } from "@/server/cash-flow/http";
import { getStatementHistory, saveStatement, statementPropertyId } from "@/server/property/statements";

export const runtime = "nodejs";
export const GET = api(({ userId, url }) => getStatementHistory(userId, statementPropertyId(url.searchParams)));
export const POST = api(async ({ userId, body }) => saveStatement(userId, await body()), { status: 201 });
