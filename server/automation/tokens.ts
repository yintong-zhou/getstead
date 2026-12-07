// Personal automation tokens (iPhone Shortcuts, scripts). A token is shown once at creation; only its
// SHA-256 digest is stored. It authenticates nothing but the routes in app/api/automation, and only
// while the owner's API switch is on.

import { digestToken, newToken } from "../auth/crypto.ts";
import { db } from "../auth/database.ts";
import { attemptsUsed, limitOf } from "../auth/limits.ts";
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

export type TokenRefusal = "api_disabled" | "token_suspended" | "token_expired";

/** Why a known token of an allowed user is refused right now, or null when it may act. */
export function tokenRefusal(token: { apiEnabled: boolean; suspendedAt: Date | null; expiresAt: Date | null }, now: Date): TokenRefusal | null {
  if (!token.apiEnabled) return "api_disabled";
  if (token.suspendedAt) return "token_suspended";
  // No expiry unless the user chose one at creation.
  if (token.expiresAt && token.expiresAt <= now) return "token_expired";
  return null;
}

/** A known token. `refusal` set: the request is refused, but it is still the owner's to see in the API log. */
export type TokenAuth = { userId: string; tokenId: string; label: string; refusal: TokenRefusal | null };

/** The token a bearer header names, or null for an unknown token or a user who cannot hold tokens. */
export async function authenticateToken(header: string | null, now = new Date()): Promise<TokenAuth | null> {
  const tokenDigest = bearerDigest(header);
  if (!tokenDigest) return null;
  const token = await db().automationToken.findUnique({
    where: { tokenDigest },
    select: {
      id: true, userId: true, label: true, lastUsedAt: true, expiresAt: true, suspendedAt: true,
      user: { select: { role: true, mustChangePassword: true, disabledAt: true, apiEnabled: true } },
    },
  });
  if (!token || !tokenUserAllowed(token.user)) return null;
  const refusal = tokenRefusal({ ...token, apiEnabled: token.user.apiEnabled }, now);
  if (!refusal && (!token.lastUsedAt || now.getTime() - token.lastUsedAt.getTime() >= LAST_USED_RESOLUTION_MS)) {
    // Best effort: a failed timestamp must not refuse a valid token.
    await db().automationToken.update({ where: { id: token.id }, data: { lastUsedAt: now }, select: { id: true } }).catch(() => undefined);
  }
  return { userId: token.userId, tokenId: token.id, label: token.label, refusal };
}

export type Quota = { used: number; max: number; resetsAt: string | null };
export type TokenDto = {
  id: string; label: string; createdAt: string; lastUsedAt: string | null; expiresAt: string | null; suspendedAt: string | null;
  /** Requests used in the current 15-minute window: movements and catalog reads. */
  quota: { moves: Quota; reads: Quota };
};

export async function listTokens(userId: string, now = new Date()): Promise<TokenDto[]> {
  const rows = await db().automationToken.findMany({
    where: { userId }, orderBy: { createdAt: "asc" },
    select: { id: true, label: true, createdAt: true, lastUsedAt: true, expiresAt: true, suspendedAt: true, tokenDigest: true },
  });
  return Promise.all(rows.map(async ({ tokenDigest, ...row }) => {
    // The limiter key is the hex digest, exactly as server/automation/http.ts reserves it.
    const subject = Buffer.from(tokenDigest).toString("hex");
    const [moves, reads] = await Promise.all([attemptsUsed("automove", subject, now), attemptsUsed("autocat", subject, now)]);
    return {
      ...row,
      createdAt: row.createdAt.toISOString(), lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt?.toISOString() ?? null, suspendedAt: row.suspendedAt?.toISOString() ?? null,
      quota: { moves: { ...moves, max: limitOf("automove") }, reads: { ...reads, max: limitOf("autocat") } },
    };
  }));
}

export async function apiEnabled(userId: string) {
  const user = await db().user.findUniqueOrThrow({ where: { id: userId }, select: { apiEnabled: true } });
  return user.apiEnabled;
}

/** The switch and the number of tokens that can act now, for the Settings card. */
export async function apiSummary(userId: string, now = new Date()) {
  const [user, activeTokens] = await Promise.all([
    db().user.findUniqueOrThrow({ where: { id: userId }, select: { apiEnabled: true } }),
    db().automationToken.count({ where: { userId, suspendedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
  ]);
  return { enabled: user.apiEnabled, activeTokens };
}

/** Management actions on the API (log export, new tokens) need the switch on. */
export async function requireApi(userId: string) {
  if (!await apiEnabled(userId)) throw new ApiError(409, "api_disabled");
}

/** The API switch. Off keeps the tokens but refuses every request made with them. */
export async function setApiEnabled(userId: string, input: Record<string, unknown>) {
  const reader = new Reader(input);
  const enabled = reader.optionalBool("enabled");
  reader.done();
  if (enabled === undefined) throw new ApiError(422, "validation", "enabled");
  await db().user.update({ where: { id: userId }, data: { apiEnabled: enabled }, select: { id: true } });
  await recordEvent({ kind: "SECURITY", code: enabled ? "automation_api_enabled" : "automation_api_disabled", route: "/api/cash-flow/automation-api", method: "PATCH", userId });
  return { enabled };
}

/** `expiresInDays` is optional: absent, the token never expires. */
export async function createToken(userId: string, input: Record<string, unknown>, now = new Date()) {
  const { currentPassword, ...fields } = input;
  const reader = new Reader(fields);
  const label = reader.text("label", 40);
  const days = reader.has("expiresInDays") ? reader.integer("expiresInDays", 1, 365) : undefined;
  reader.done();
  await requireApi(userId);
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

/** Pauses or resumes one token without revoking it. */
export async function setTokenSuspended(userId: string, id: string, input: Record<string, unknown>, now = new Date()) {
  const reader = new Reader(input);
  const suspended = reader.optionalBool("suspended");
  reader.done();
  if (suspended === undefined) throw new ApiError(422, "validation", "suspended");
  const { count } = await db().automationToken.updateMany({ where: { id, userId }, data: { suspendedAt: suspended ? now : null } });
  if (count === 0) throw notFound();
  await recordEvent({
    kind: "SECURITY", code: suspended ? "automation_token_suspended" : "automation_token_resumed",
    route: "/api/cash-flow/automation-tokens/:id", method: "PATCH", userId,
  });
  return { suspended };
}

export async function revokeToken(userId: string, id: string) {
  const { count } = await db().automationToken.deleteMany({ where: { id, userId } });
  if (count === 0) throw notFound();
  await recordEvent({ kind: "SECURITY", code: "automation_token_revoked", route: "/api/cash-flow/automation-tokens/:id", method: "DELETE", userId });
}
