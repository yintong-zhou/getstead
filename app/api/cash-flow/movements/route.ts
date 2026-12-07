import { api } from "@/server/cash-flow/http";
import { ApiError } from "@/server/cash-flow/errors";
import { createMovement, listMovements, listMovementsPage, purgeVoided } from "@/server/cash-flow/movements";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = api(({ userId, url }) => (url.searchParams.has("page") ? listMovementsPage(userId, url.searchParams) : listMovements(userId, url.searchParams)));
// Deleting every voided movement is explicit: a bare DELETE on the collection does nothing.
export const DELETE = api(({ userId, url }) => {
  if (url.searchParams.get("voided") !== "1") throw new ApiError(422, "validation", "voided");
  return purgeVoided(userId);
});
export const POST = api(async ({ userId, body }) => createMovement(userId, await body()), { status: 201 });
