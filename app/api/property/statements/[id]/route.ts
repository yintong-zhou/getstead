import { api } from "@/server/cash-flow/http";
import { paramId } from "@/server/cash-flow/validate";
import { deleteStatement, saveStatement } from "@/server/property/statements";

export const runtime = "nodejs";
export const PATCH = api<{ id: string }>(async ({ userId, params, body }) => saveStatement(userId, await body(), paramId(params.id)));
export const DELETE = api<{ id: string }>(async ({ userId, params, body }) => deleteStatement(userId, paramId(params.id), await body()));
