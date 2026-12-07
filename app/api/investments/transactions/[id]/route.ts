import { api } from "@/server/cash-flow/http";
import { paramId } from "@/server/cash-flow/validate";
import { deleteTransaction, updateTransaction } from "@/server/investments/service";

export const runtime = "nodejs";
export const DELETE = api<{ id: string }>(({ userId, params }) => deleteTransaction(userId, paramId(params.id)));
export const PATCH = api<{ id: string }>(async ({ userId, params, body }) => updateTransaction(userId, paramId(params.id), await body()));
