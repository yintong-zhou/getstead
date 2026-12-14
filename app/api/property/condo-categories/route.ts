import { api } from "@/server/cash-flow/http";
import { listCondoCategories, saveCondoCategory, statementPropertyId } from "@/server/property/statements";

export const runtime = "nodejs";
export const GET = api(({ userId, url }) => listCondoCategories(userId, statementPropertyId(url.searchParams)));
export const POST = api(async ({ userId, body }) => saveCondoCategory(userId, await body()), { status: 201 });
