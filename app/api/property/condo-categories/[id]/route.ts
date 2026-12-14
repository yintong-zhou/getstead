import { api } from "@/server/cash-flow/http";
import { paramId } from "@/server/cash-flow/validate";
import { saveCondoCategory } from "@/server/property/statements";

export const runtime = "nodejs";
export const PATCH = api<{ id: string }>(async ({ userId, params, body }) => saveCondoCategory(userId, await body(), paramId(params.id)));
