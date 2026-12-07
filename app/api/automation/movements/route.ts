import { automation } from "@/server/automation/http";
import { addMovement } from "@/server/automation/entry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = automation(async ({ userId, body }) => addMovement(userId, await body()), { limit: "automove", status: 201 });
