import { WaitlistAcceptedResponseSchema, WaitlistVerifyResponseSchema } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import type { DeletionRequestDecision, VerificationDecision } from './flows';
import {
  deletionRequestResponse,
  registrationResponse,
  verificationResponse,
} from './public-response';
import type { RegistrationDecision } from './registration';

const registrations: RegistrationDecision[] = [
  { action: 'create', replacesExpired: false, sendVerification: true },
  { action: 'create', replacesExpired: true, sendVerification: true },
  { action: 'resend_verification' },
  { action: 'none', reason: 'suppressed' },
  { action: 'none', reason: 'throttled' },
  { action: 'none', reason: 'already_confirmed' },
];
const deletionRequests: DeletionRequestDecision[] = [
  { action: 'send_delete_link' },
  { action: 'none', reason: 'no_entry' },
  { action: 'none', reason: 'suppressed' },
  { action: 'none', reason: 'throttled' },
];
const failedVerifications: VerificationDecision[] = (
  [
    'not_found',
    'wrong_purpose',
    'used',
    'expired',
    'status_mismatch',
    'invalid_transition',
  ] as const
).map((reason) => ({ ok: false, reason }));

const bytes = (v: unknown) => JSON.stringify(v);

describe('enumeration-resistant public responses', () => {
  it('answers every registration outcome with the same bytes', () => {
    const bodies = new Set(registrations.map((d) => bytes(registrationResponse(d))));
    expect([...bodies]).toEqual(['{"ok":true}']);
  });

  it('answers every deletion request outcome with the same bytes', () => {
    const bodies = new Set(deletionRequests.map((d) => bytes(deletionRequestResponse(d))));
    expect([...bodies]).toEqual(['{"ok":true}']);
  });

  it('collapses every verification failure into one "invalid" with no reason', () => {
    const bodies = new Set(failedVerifications.map((d) => bytes(verificationResponse(d))));
    expect([...bodies]).toEqual(['{"state":"invalid"}']);
    expect(
      verificationResponse({
        ok: true,
        status: 'verified',
        consumeToken: true,
        issueManageToken: true,
      }),
    ).toEqual({ state: 'verified' });
  });

  it('matches the published response schemas', () => {
    for (const d of registrations) WaitlistAcceptedResponseSchema.parse(registrationResponse(d));
    for (const d of deletionRequests)
      WaitlistAcceptedResponseSchema.parse(deletionRequestResponse(d));
    for (const d of failedVerifications)
      WaitlistVerifyResponseSchema.parse(verificationResponse(d));
  });

  it('returns a fresh object each time, so a caller cannot alter a shared response', () => {
    expect(registrationResponse(registrations[0]!)).not.toBe(
      registrationResponse(registrations[0]!),
    );
  });
});
