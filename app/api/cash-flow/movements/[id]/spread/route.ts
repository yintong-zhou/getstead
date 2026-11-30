import { api } from "@/server/cash-flow/http";
import { closeSpread, setSpread } from "@/server/cash-flow/movements";
import { paramId } from "@/server/cash-flow/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sets, changes or reopens a spread ({ months }), or removes it ({ months: null }). */
export const PUT = api<{ id: string }>(async ({ userId, params, body }) => setSpread(userId, paramId(params.id), await body()));
/** Closes the spread early ({ closedOn, refundCents, description }). */
export const POST = api<{ id: string }>(async ({ userId, params, body }) => closeSpread(userId, paramId(params.id), await body()));
