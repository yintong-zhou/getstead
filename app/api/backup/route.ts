import { MAX_BACKUP_BYTES } from "@/lib/backup-crypto";
import { recordEvent } from "@/server/admin/logs";
import { readAuthBody } from "@/server/auth/http";
import { importBackup } from "@/server/backup/import";
import { ApiError } from "@/server/cash-flow/errors";
import { api } from "@/server/cash-flow/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const event = { kind: "SECURITY", route: "/api/backup" } as const;

export const POST = api(async ({ userId, request }) => {
  if (Number(request.headers.get("content-length")) > MAX_BACKUP_BYTES) throw new ApiError(413, "backup_too_large");
  const body = await readAuthBody(request, MAX_BACKUP_BYTES);
  if (!body) throw new ApiError(400, "bad_body");
  const counts = await importBackup(userId, body);
  await recordEvent({ ...event, code: "backup_imported", method: "POST", userId });
  return counts;
});
