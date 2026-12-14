import type {
  SuppressionReason,
  WaitlistAiTool,
  WaitlistPreferenceChanges,
  WaitlistStatus,
  WaitlistUseCase,
  WaitlistConsentEvent,
} from '@go-ship/schemas';
import { changeMarketingConsent, unsubscribeConsent } from './consent';
import { canEmailAgain, type EntryState } from './registration';
import { nextStatus } from './status';
import { checkToken, type StoredToken, type TokenRejection } from './tokens';

/*
 * Decisions for the token-driven flows. Each one checks the token for its own purpose first, so
 * a token of one purpose can never drive another flow. The caller (M5 service, M4 function)
 * applies the effects atomically, including marking a single-use token used.
 */

export type Rejected = { ok: false; reason: TokenRejection | 'invalid_transition' };

/** Verify: pending → verified, spend the verify token, issue the (rotated) manage token. */
export type VerificationDecision =
  { ok: true; status: WaitlistStatus; consumeToken: true; issueManageToken: true } | Rejected;

export function decideVerification(
  token: StoredToken | null,
  status: WaitlistStatus | null,
  now: Date,
): VerificationDecision {
  const check = checkToken(token, 'verify', status, now);
  if (!check.ok) return check;
  if (status === null) return { ok: false, reason: 'not_found' };
  const next = nextStatus(status, 'verify');
  if (!next.ok) return { ok: false, reason: 'invalid_transition' };
  return { ok: true, status: next.status, consumeToken: true, issueManageToken: true };
}

/** The optional profile and consent a manage token can change. */
export interface Preferences {
  readonly useCase: WaitlistUseCase | null;
  readonly aiTool: WaitlistAiTool | null;
  readonly marketingOptIn: boolean;
}

export type PreferencesDecision =
  { ok: true; preferences: Preferences; events: readonly WaitlistConsentEvent[] } | Rejected;

/** Preferences: enum fields replace the stored ones; consent changes only when asked. */
export function decidePreferences(
  token: StoredToken | null,
  status: WaitlistStatus | null,
  current: Preferences,
  changes: WaitlistPreferenceChanges,
  noticeVersion: string,
  now: Date,
): PreferencesDecision {
  const check = checkToken(token, 'manage', status, now);
  if (!check.ok) return check;
  const consent = changeMarketingConsent(
    current.marketingOptIn,
    changes.marketingOptIn,
    noticeVersion,
  );
  return {
    ok: true,
    preferences: {
      useCase: changes.useCase ?? current.useCase,
      aiTool: changes.aiTool ?? current.aiTool,
      marketingOptIn: consent.marketingOptIn,
    },
    events: consent.events,
  };
}

export type UnsubscribeDecision =
  { ok: true; marketingOptIn: false; events: readonly WaitlistConsentEvent[] } | Rejected;

/** Unsubscribe with the manage token: immediate opt-out, idempotent. */
export function decideUnsubscribe(
  token: StoredToken | null,
  status: WaitlistStatus | null,
  currentOptIn: boolean,
  noticeVersion: string,
  now: Date,
): UnsubscribeDecision {
  const check = checkToken(token, 'manage', status, now);
  if (!check.ok) return check;
  return {
    ok: true,
    marketingOptIn: false,
    events: unsubscribeConsent(currentOptIn, noticeVersion).events,
  };
}

export type DeletionRequestDecision =
  | { action: 'send_delete_link' }
  | { action: 'none'; reason: 'no_entry' | 'suppressed' | 'throttled' };

/** Deletion request by email: a delete link goes only to an existing, unsuppressed entry. */
export function decideDeletionRequest(input: {
  existing: Pick<EntryState, 'lastEmailAt'> | null;
  suppressed: boolean;
  now: Date;
}): DeletionRequestDecision {
  if (input.suppressed) return { action: 'none', reason: 'suppressed' };
  if (input.existing === null) return { action: 'none', reason: 'no_entry' };
  if (!canEmailAgain(input.existing.lastEmailAt, input.now))
    return { action: 'none', reason: 'throttled' };
  return { action: 'send_delete_link' };
}

export type DeletionDecision =
  { ok: true; deleteEntry: true; suppression: SuppressionReason } | Rejected;

/** Deletion confirm: hard-delete the entry (tokens and consent events go with it) and suppress. */
export function decideDeletion(
  token: StoredToken | null,
  status: WaitlistStatus | null,
  now: Date,
): DeletionDecision {
  const check = checkToken(token, 'delete', status, now);
  if (!check.ok) return check;
  return { ok: true, deleteEntry: true, suppression: 'deleted' };
}
