import { encryptBackup, MAX_BACKUP_BYTES } from "../../lib/backup-crypto.ts";
import { validNewPassword } from "../auth/inputs.ts";
import { readSession } from "../auth/service.ts";
import { ApiError } from "../cash-flow/errors.ts";
import { verifiedHash } from "../profile/service.ts";
import { exportBackup } from "./export.ts";

export async function downloadBackup(userId: string, sessionToken: string, input: Record<string, unknown>) {
  const { currentPassword, passphrase } = input;
  await verifiedHash(userId, currentPassword);
  if (!validNewPassword(passphrase) || [...passphrase.trim()].length < 15 || passphrase === currentPassword) {
    throw new ApiError(422, "backup_passphrase");
  }
  // A password reset or account suspension during verification invalidates the session.
  const session = await readSession(sessionToken);
  if (session?.userId !== userId || session.admin || session.mustChangePassword) throw new ApiError(401, "unauthenticated");
  const data = new TextEncoder().encode(JSON.stringify(await exportBackup(userId)));
  if (data.byteLength > MAX_BACKUP_BYTES) throw new ApiError(413, "backup_too_large");
  return encryptBackup(data, passphrase);
}
