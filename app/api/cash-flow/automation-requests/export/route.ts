import { NextResponse } from "next/server";
import { parseApiQuery } from "@/server/automation/query";
import { requestsCsv } from "@/server/automation/requests";
import { requireApi } from "@/server/automation/tokens";
import { romeToday } from "@/server/cash-flow/dates";
import { api } from "@/server/cash-flow/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The filtered API request log as CSV (same filters as the page, without paging). */
export const GET = api(async ({ userId, url }) => {
  await requireApi(userId);
  const csv = await requestsCsv(userId, parseApiQuery(Object.fromEntries(url.searchParams)));
  return new NextResponse(csv, { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="getstead-api-requests-${romeToday()}.csv"`,
    "X-Content-Type-Options": "nosniff",
  } });
});
