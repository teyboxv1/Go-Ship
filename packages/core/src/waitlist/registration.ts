import type { WaitlistStatus } from '@go-ship/schemas';
import { EMAIL_RESEND_INTERVAL_MS, PENDING_RETENTION_MS, elapsedMs } from './policy';

/*
 * What a registration does, decided from what the repository found. Whatever the decision, the
 * public answer is the same `{ ok: true }` (public-response.ts), so a caller learns nothing about
 * whether the address is new, pending, confirmed or suppressed.
 */

/** The parts of an existing entry the rules need. */
export interface EntryState {
  readonly status: WaitlistStatus;
  readonly createdAt: Date;
  /** Last email of any kind sent to this entry; null if none. */
  readonly lastEmailAt: Date | null;
}

export type RegistrationDecision =
  /** Create a pending entry (replacing an expired unverified one) and send a verify link. */
  | { action: 'create'; replacesExpired: boolean; sendVerification: true }
  /** Same pending entry; issue a fresh verify link (superseding the old one) and send it. */
  | { action: 'resend_verification' }
  | { action: 'none'; reason: 'suppressed' | 'throttled' | 'already_confirmed' };

/** At most one email per entry per window. A `lastEmailAt` in the future blocks (clock skew). */
export function canEmailAgain(lastEmailAt: Date | null, now: Date): boolean {
  return lastEmailAt === null || elapsedMs(lastEmailAt, now) >= EMAIL_RESEND_INTERVAL_MS;
}

/** An unverified entry past retention counts as gone (M4 also prunes it). */
export function isExpiredPending(
  entry: Pick<EntryState, 'status' | 'createdAt'>,
  now: Date,
): boolean {
  return entry.status === 'pending' && elapsedMs(entry.createdAt, now) >= PENDING_RETENTION_MS;
}

/**
 * - Suppressed address: nothing is stored and nothing is sent, even if no entry exists.
 * - New address: create it pending with the submitted consent, send a verify link.
 * - Pending: resend the link unless an email went out within the window. Stored data, locale
 *   and consent are left as they are.
 * - Verified, invited or joined: nothing changes and nothing is sent.
 */
export function decideRegistration(input: {
  existing: EntryState | null;
  suppressed: boolean;
  now: Date;
}): RegistrationDecision {
  const { existing, suppressed, now } = input;
  if (suppressed) return { action: 'none', reason: 'suppressed' };
  if (existing === null || isExpiredPending(existing, now)) {
    return { action: 'create', replacesExpired: existing !== null, sendVerification: true };
  }
  if (existing.status !== 'pending') return { action: 'none', reason: 'already_confirmed' };
  if (!canEmailAgain(existing.lastEmailAt, now)) return { action: 'none', reason: 'throttled' };
  return { action: 'resend_verification' };
}
