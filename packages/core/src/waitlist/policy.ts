/*
 * Waitlist time policies (docs/plans/marketing-app-architecture.md §6.2, §7.2, §11.3).
 * All values are milliseconds. Core never reads the clock: callers pass `now`.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** At most one email per entry in this window (verification resends and deletion links). */
export const EMAIL_RESEND_INTERVAL_MS = 10 * MINUTE;

/** Unverified entries are deleted this long after they were created. */
export const PENDING_RETENTION_MS = 30 * DAY;

export const VERIFY_TOKEN_TTL_MS = 24 * HOUR;
export const DELETE_TOKEN_TTL_MS = HOUR;
/** M7 invite bridge; defined so the purpose set is complete. */
export const INVITE_TOKEN_TTL_MS = 7 * DAY;

/** Elapsed time from `since` to `now`, or a negative number if `since` is in the future. */
export const elapsedMs = (since: Date, now: Date): number => now.getTime() - since.getTime();
