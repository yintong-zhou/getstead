import { api } from "@/server/cash-flow/http";
import { ApiError } from "@/server/cash-flow/errors";
import { createTransaction, listTransactions, purgeVoidedTransactions } from "@/server/investments/service";

export const runtime = "nodejs";
export const GET = api(({ userId }) => listTransactions(userId));
// Deleting every voided transaction is explicit: a bare DELETE on the collection does nothing.
export const DELETE = api(({ userId, url }) => {
  if (url.searchParams.get("voided") !== "1") throw new ApiError(422, "validation", "voided");
  return purgeVoidedTransactions(userId);
});
export const POST = api(async ({ userId, body }) => createTransaction(userId, await body()), { status: 201 });
