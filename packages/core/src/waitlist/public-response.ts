import type { WaitlistAcceptedResponse, WaitlistVerifyResponse } from '@go-ship/schemas';
import type { DeletionRequestDecision, VerificationDecision } from './flows';
import type { RegistrationDecision } from './registration';

/*
 * The only bodies the public endpoints may return. Internal reasons (suppressed, throttled,
 * already confirmed, expired, used…) never reach them. Equal bodies are necessary but not
 * sufficient against enumeration: M5 must also keep status codes, headers and the amount of
 * work the same, and M4 must do the same database work on every path.
 */

export const registrationResponse = (
  _decision: RegistrationDecision,
): WaitlistAcceptedResponse => ({
  ok: true,
});

export const deletionRequestResponse = (
  _decision: DeletionRequestDecision,
): WaitlistAcceptedResponse => ({
  ok: true,
});

export const verificationResponse = (decision: VerificationDecision): WaitlistVerifyResponse => ({
  state: decision.ok ? 'verified' : 'invalid',
});
