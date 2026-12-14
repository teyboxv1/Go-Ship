import {
  WaitlistNoticeVersionSchema,
  type WaitlistConsentEvent,
  type WaitlistStatus,
} from '@go-ship/schemas';

/*
 * Consent rules (docs/plans/marketing-app-architecture.md §7.2, §10.2; master plan A2.3):
 * - Joining the waitlist and marketing consent are separate. Joining records that the privacy
 *   notice was shown (`waitlist_notice`); marketing is a separate, optional choice that
 *   defaults to no.
 * - Opt-in and opt-out each produce one event carrying the notice version. Asking for the
 *   current state again produces no event and changes nothing.
 * - Consent changes only through an explicit choice: on registration of a new entry, or with
 *   the `manage` token (preferences, unsubscribe). A repeated registration never changes it,
 *   so an unauthenticated request cannot opt someone in or out (see registration.ts).
 */

export interface ConsentChange {
  readonly marketingOptIn: boolean;
  readonly events: readonly WaitlistConsentEvent[];
}

/** The notice version is server configuration; a bad value is a deployment error. */
function checkedVersion(noticeVersion: string): string {
  if (!WaitlistNoticeVersionSchema.safeParse(noticeVersion).success) {
    throw new RangeError('Invalid privacy notice version');
  }
  return noticeVersion;
}

/** Consent recorded when a new entry is created. */
export function registrationConsent(marketingOptIn: boolean, noticeVersion: string): ConsentChange {
  const v = checkedVersion(noticeVersion);
  const events: WaitlistConsentEvent[] = [{ kind: 'waitlist_notice', noticeVersion: v }];
  if (marketingOptIn) events.push({ kind: 'marketing_opt_in', noticeVersion: v });
  return { marketingOptIn, events };
}

/** An explicit marketing choice. `undefined` means the request did not touch consent. */
export function changeMarketingConsent(
  current: boolean,
  requested: boolean | undefined,
  noticeVersion: string,
): ConsentChange {
  const v = checkedVersion(noticeVersion);
  if (requested === undefined || requested === current)
    return { marketingOptIn: current, events: [] };
  return {
    marketingOptIn: requested,
    events: [{ kind: requested ? 'marketing_opt_in' : 'marketing_opt_out', noticeVersion: v }],
  };
}

/** Unsubscribe: an opt-out that takes effect at once and is a no-op when already out. */
export const unsubscribeConsent = (current: boolean, noticeVersion: string): ConsentChange =>
  changeMarketingConsent(current, false, noticeVersion);

export interface MailState {
  readonly status: WaitlistStatus;
  readonly marketingOptIn: boolean;
  /** The address has a suppression record (deleted, complaint or hard bounce). */
  readonly suppressed: boolean;
}

/** Service email (verification, deletion link): anything except a suppressed address. */
export const maySendServiceEmail = (s: Pick<MailState, 'suppressed'>): boolean => !s.suppressed;

/** Marketing email: confirmed address (double opt-in), opted in, and not suppressed. */
export const maySendMarketing = (s: MailState): boolean =>
  !s.suppressed && s.marketingOptIn && s.status !== 'pending';
