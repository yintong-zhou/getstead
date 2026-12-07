import { encryptionKey } from "./config.ts";
import { digestRateLimitSubject } from "./crypto.ts";
import { db } from "./database.ts";

/** Attempts allowed per 15-minute window. `phase` is a VarChar(8) column: "waitlist" is exactly 8 characters. */
const LIMITS = { password: 5, reauth: 5, mfa: 5, waitlist: 5, logo: 20, automove: 10, autocat: 30 } as const;
export type LimitPhase = keyof typeof LIMITS;

export const limitOf = (phase: LimitPhase) => LIMITS[phase];

/** Attempts used in the current window and when it resets; zero when no window is open. Read-only. */
export async function attemptsUsed(phase: LimitPhase, value: string, now = new Date()) {
  const row = await db().authLimit.findUnique({
    where: { phase_subjectDigest: { phase, subjectDigest: digestRateLimitSubject(encryptionKey(), value) } },
    select: { attempts: true, windowUntil: true },
  });
  return row && row.windowUntil > now ? { used: row.attempts, resetsAt: row.windowUntil.toISOString() } : { used: 0, resetsAt: null };
}

export async function reserveAttempt(phase: LimitPhase, value: string) {
  const subject = digestRateLimitSubject(encryptionKey(), value);
  const reserved = await db().$executeRaw`
    INSERT INTO stead_auth_limits AS limits (phase, subject_digest, attempts, window_until)
    VALUES (${phase}, ${subject}, 1, statement_timestamp() + interval '15 minutes')
    ON CONFLICT (phase, subject_digest) DO UPDATE
    SET attempts = CASE WHEN limits.window_until <= statement_timestamp() THEN 1 ELSE limits.attempts + 1 END,
        window_until = CASE WHEN limits.window_until <= statement_timestamp()
          THEN EXCLUDED.window_until ELSE limits.window_until END
    WHERE limits.attempts < ${LIMITS[phase]} OR limits.window_until <= statement_timestamp()
  `;
  return reserved === 1;
}
