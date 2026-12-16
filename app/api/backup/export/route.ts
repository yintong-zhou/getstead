import { NextResponse } from "next/server";
import { recordEvent } from "@/server/admin/logs";
import { downloadBackup } from "@/server/backup/download";
import { romeToday } from "@/server/cash-flow/dates";
import { api } from "@/server/cash-flow/http";

export const runtime = "nodejs";

export const POST = api(async ({ userId, sessionToken, body }) => {
  const file = await downloadBackup(userId, sessionToken, await body());
  await recordEvent({ kind: "SECURITY", route: "/api/backup/export", code: "backup_exported", method: "POST", userId }, 60_000);
  return new NextResponse(file, { headers: {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="getstead-backup-${romeToday()}.stead"`,
    "X-Content-Type-Options": "nosniff",
  } });
});
