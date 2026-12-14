import type { WaitlistStatus } from '@go-ship/schemas';

/*
 * Waitlist lifecycle (docs/plans/marketing-app-architecture.md §7.2, §9):
 *
 *   pending ──verify──► verified ──invite──► invited ──join──► joined
 *
 * - `verify` only proves the person controls the mailbox. It creates no product account.
 * - `invite` and `join` belong to the M7 invite bridge. `join` is recorded only after the app has
 *   created the user from a verified sign-in with the same email; this module does not do that.
 * - There is no `removed` status: deletion is a hard delete plus a suppression record, allowed
 *   from any status (see deletion.ts).
 * Every other pair is illegal, including staying in place and going backwards.
 */
export type WaitlistTransition = 'verify' | 'invite' | 'join';

export const WAITLIST_TRANSITIONS: Readonly<
  Record<WaitlistStatus, Readonly<Partial<Record<WaitlistTransition, WaitlistStatus>>>>
> = {
  pending: { verify: 'verified' },
  verified: { invite: 'invited' },
  invited: { join: 'joined' },
  joined: {},
};

export type TransitionResult =
  | { ok: true; status: WaitlistStatus }
  | {
      ok: false;
      reason: 'invalid_transition';
      from: WaitlistStatus;
      transition: WaitlistTransition;
    };

export function nextStatus(from: WaitlistStatus, transition: WaitlistTransition): TransitionResult {
  const to = WAITLIST_TRANSITIONS[from][transition];
  return to
    ? { ok: true, status: to }
    : { ok: false, reason: 'invalid_transition', from, transition };
}

/** True once the address has been confirmed (verified, invited or joined). */
export const isConfirmed = (status: WaitlistStatus): boolean => status !== 'pending';
