// Personal automation tokens (iPhone Shortcuts, scripts). A token is shown once at creation; only its
// SHA-256 digest is stored. It authenticates nothing but the routes in app/api/automation.

import { digestToken, newToken } from "../auth/crypto.ts";
import { db } from "../auth/database.ts";
import { recordEvent } from "../admin/logs.ts";
import { ApiError, notFound } from "../cash-flow/errors.ts";
import { Reader } from "../cash-flow/validate.ts";
import { verifiedHash } from "../profile/service.ts";

export const TOKEN_PREFIX = "gst_";
const MAX_TOKENS = 10;
// Last use is informative only: writing it on every request would be a write per movement.
const LAST_USED_RESOLUTION_MS = 60 * 60_000;

/** The token digest from an `Authorization: Bearer gst_…` header, or null for anything else. */
export function bearerDigest(header: string | null) {
  const match = /^Bearer gst_([A-Za-z0-9_-]{43})$/.exec(header?.trim() ?? "");
  return match ? digestToken(match[1]) : null;
}

export type TokenUser = { role: string; mustChangePassword: boolean; disabledAt: Date | null };

/** Tokens act only for active user accounts: admins hold no finance data, and a temporary password locks the app. */
export function tokenUserAllowed(user: TokenUser) {
  return user.disabledAt === null && user.role !== "ADMIN" && !user.mustChangePassword;
}

/** The user id a bearer header authenticates, or null. */
export async function authenticateToken(header: string | null, now = new Date()) {
  const tokenDigest = bearerDigest(header);
  if (!tokenDigest) return null;
  const token = await db().automationToken.findUnique({
    where: { tokenDigest },
    select: { id: true, userId: true, lastUsedAt: true, expiresAt: true, user: { select: { role: true, mustChangePassword: true, disabledAt: true } } },
  });
  if (!token || !tokenUserAllowed(token.user)) return null;
  // No expiry unless the user chose one at creation.
  if (token.expiresAt && token.expiresAt <= now) return null;
  if (!token.lastUsedAt || now.getTime() - token.lastUsedAt.getTime() >= LAST_USED_RESOLUTION_MS) {
    // Best effort: a failed timestamp must not refuse a valid token.
    await db().automationToken.update({ where: { id: token.id }, data: { lastUsedAt: now }, select: { id: true } }).catch(() => undefined);
  }
  return token.userId;
}

export type TokenDto = { id: string; label: string; createdAt: string; lastUsedAt: string | null; expiresAt: string | null };

export async function listTokens(userId: string): Promise<TokenDto[]> {
  const rows = await db().automationToken.findMany({
    where: { userId }, orderBy: { createdAt: "asc" },
    select: { id: true, label: true, createdAt: true, lastUsedAt: true, expiresAt: true },
  });
  return rows.map((row) => ({
    ...row, createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt?.toISOString() ?? null, expiresAt: row.expiresAt?.toISOString() ?? null,
  }));
}

/** `expiresInDays` is optional: absent, the token never expires. */
export async function createToken(userId: string, input: Record<string, unknown>, now = new Date()) {
  const { currentPassword, ...fields } = input;
  const reader = new Reader(fields);
  const label = reader.text("label", 40);
  const days = reader.has("expiresInDays") ? reader.integer("expiresInDays", 1, 365) : undefined;
  reader.done();
  // Creating a long-lived credential needs the password, so a stolen session cannot plant one.
  await verifiedHash(userId, currentPassword);
  if (await db().automationToken.count({ where: { userId } }) >= MAX_TOKENS) throw new ApiError(409, "token_limit");

  const secret = newToken();
  const row = await db().automationToken.create({
    data: { userId, label, tokenDigest: digestToken(secret)!, expiresAt: days ? new Date(now.getTime() + days * 86_400_000) : null },
    select: { id: true, label: true },
  });
  await recordEvent({ kind: "SECURITY", code: "automation_token_created", route: "/api/cash-flow/automation-tokens", method: "POST", userId });
  return { ...row, token: TOKEN_PREFIX + secret };
}

export async function revokeToken(userId: string, id: string) {
  const { count } = await db().automationToken.deleteMany({ where: { id, userId } });
  if (count === 0) throw notFound();
  await recordEvent({ kind: "SECURITY", code: "automation_token_revoked", route: "/api/cash-flow/automation-tokens/:id", method: "DELETE", userId });
}
