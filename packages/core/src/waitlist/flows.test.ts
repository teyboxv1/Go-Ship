import type { WaitlistTokenPurpose } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import {
  decideDeletion,
  decideDeletionRequest,
  decidePreferences,
  decideUnsubscribe,
  decideVerification,
  type Preferences,
} from './flows';
import { tokenExpiresAt, type StoredToken } from './tokens';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const V = '2026-12-01';
const token = (purpose: WaitlistTokenPurpose, usedAt: Date | null = null): StoredToken => ({
  purpose,
  expiresAt: tokenExpiresAt(purpose, NOW),
  usedAt,
});
const later = (ms: number) => new Date(NOW.getTime() + ms);
const prefs: Preferences = { useCase: null, aiTool: null, marketingOptIn: false };

describe('verification', () => {
  it('verifies a pending entry, spends the token and issues a manage token', () => {
    expect(decideVerification(token('verify'), 'pending', NOW)).toEqual({
      ok: true,
      status: 'verified',
      consumeToken: true,
      issueManageToken: true,
    });
  });

  it.each([
    ['a second use', token('verify', NOW), 'pending', NOW, 'used'],
    ['an expired link', token('verify'), 'pending', later(24 * 3_600_000), 'expired'],
    ['a manage token', token('manage'), 'pending', NOW, 'wrong_purpose'],
    ['a delete token', token('delete'), 'pending', NOW, 'wrong_purpose'],
    ['an already verified entry', token('verify'), 'verified', NOW, 'status_mismatch'],
    ['an unknown token', null, null, NOW, 'not_found'],
  ] as const)('rejects %s', (_label, t, status, now, reason) => {
    expect(decideVerification(t, status, now)).toEqual({ ok: false, reason });
  });
});

describe('preferences', () => {
  it('replaces enum fields and logs a consent change only when asked', () => {
    expect(
      decidePreferences(token('manage'), 'verified', prefs, { useCase: 'saas' }, V, NOW),
    ).toEqual({
      ok: true,
      preferences: { useCase: 'saas', aiTool: null, marketingOptIn: false },
      events: [],
    });
    expect(
      decidePreferences(token('manage'), 'verified', prefs, { marketingOptIn: true }, V, NOW),
    ).toEqual({
      ok: true,
      preferences: { ...prefs, marketingOptIn: true },
      events: [{ kind: 'marketing_opt_in', noticeVersion: V }],
    });
  });

  it('keeps stored values that the request leaves out', () => {
    const current: Preferences = { useCase: 'website', aiTool: 'cursor', marketingOptIn: true };
    const d = decidePreferences(token('manage'), 'joined', current, { aiTool: 'codex' }, V, NOW);
    expect(d).toEqual({ ok: true, preferences: { ...current, aiTool: 'codex' }, events: [] });
  });

  it('needs a live manage token on a confirmed entry', () => {
    expect(
      decidePreferences(token('verify'), 'verified', prefs, { useCase: 'saas' }, V, NOW),
    ).toEqual({
      ok: false,
      reason: 'wrong_purpose',
    });
    expect(
      decidePreferences(token('manage'), 'pending', prefs, { useCase: 'saas' }, V, NOW),
    ).toEqual({
      ok: false,
      reason: 'status_mismatch',
    });
    expect(
      decidePreferences(token('manage', NOW), 'verified', prefs, { useCase: 'saas' }, V, NOW),
    ).toEqual({
      ok: false,
      reason: 'used',
    });
  });
});

describe('unsubscribe', () => {
  it('opts out with one event, and repeats harmlessly', () => {
    expect(decideUnsubscribe(token('manage'), 'verified', true, V, NOW)).toEqual({
      ok: true,
      marketingOptIn: false,
      events: [{ kind: 'marketing_opt_out', noticeVersion: V }],
    });
    expect(decideUnsubscribe(token('manage'), 'verified', false, V, NOW)).toEqual({
      ok: true,
      marketingOptIn: false,
      events: [],
    });
  });

  it('does not accept a delete or verify token', () => {
    expect(decideUnsubscribe(token('delete'), 'verified', true, V, NOW)).toEqual({
      ok: false,
      reason: 'wrong_purpose',
    });
    expect(decideUnsubscribe(token('verify'), 'verified', true, V, NOW)).toEqual({
      ok: false,
      reason: 'wrong_purpose',
    });
  });
});

describe('deletion', () => {
  const MIN = 60_000;

  it('emails a delete link only to an existing, unsuppressed, unthrottled entry', () => {
    const old = { lastEmailAt: new Date(NOW.getTime() - 11 * MIN) };
    expect(decideDeletionRequest({ existing: old, suppressed: false, now: NOW })).toEqual({
      action: 'send_delete_link',
    });
    expect(decideDeletionRequest({ existing: null, suppressed: false, now: NOW })).toEqual({
      action: 'none',
      reason: 'no_entry',
    });
    expect(decideDeletionRequest({ existing: old, suppressed: true, now: NOW })).toEqual({
      action: 'none',
      reason: 'suppressed',
    });
    expect(
      decideDeletionRequest({ existing: { lastEmailAt: NOW }, suppressed: false, now: NOW }),
    ).toEqual({
      action: 'none',
      reason: 'throttled',
    });
  });

  it.each(['pending', 'verified', 'invited', 'joined'] as const)(
    'deletes a %s entry and suppresses it',
    (status) => {
      expect(decideDeletion(token('delete'), status, NOW)).toEqual({
        ok: true,
        deleteEntry: true,
        suppression: 'deleted',
      });
    },
  );

  it('rejects a manage token, an expired link and a second use', () => {
    expect(decideDeletion(token('manage'), 'verified', NOW)).toEqual({
      ok: false,
      reason: 'wrong_purpose',
    });
    expect(decideDeletion(token('delete'), 'verified', later(3_600_000))).toEqual({
      ok: false,
      reason: 'expired',
    });
    expect(decideDeletion(token('delete', NOW), 'verified', NOW)).toEqual({
      ok: false,
      reason: 'used',
    });
  });
});
