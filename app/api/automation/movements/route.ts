import { automation } from "@/server/automation/http";
import { addMovement } from "@/server/automation/entry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = automation(async ({ userId, body, note }) => {
  const movement = await addMovement(userId, await body());
  note({ movementId: movement.id, code: movement.duplicate ? "duplicate" : null });
  return movement;
}, { limit: "automove", status: 201 });
