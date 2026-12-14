import { describe, expect, it } from 'vitest';
import {
  canEmailAgain,
  decideRegistration,
  isExpiredPending,
  type EntryState,
} from './registration';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

const entry = (over: Partial<EntryState> = {}): EntryState => ({
  status: 'pending',
  createdAt: ago(DAY),
  lastEmailAt: ago(DAY),
  ...over,
});

describe('resend eligibility (one email per entry per 10 minutes)', () => {
  it('allows the first email and one exactly 10 minutes after the last', () => {
    expect(canEmailAgain(null, NOW)).toBe(true);
    expect(canEmailAgain(ago(10 * MIN), NOW)).toBe(true);
  });

  it('blocks inside the window and when the last send is in the future', () => {
    expect(canEmailAgain(ago(10 * MIN - 1), NOW)).toBe(false);
    expect(canEmailAgain(NOW, NOW)).toBe(false);
    expect(canEmailAgain(new Date(NOW.getTime() + MIN), NOW)).toBe(false);
  });
});

describe('pending retention (30 days)', () => {
  it('expires an unverified entry at exactly 30 days', () => {
    expect(isExpiredPending(entry({ createdAt: ago(30 * DAY - 1) }), NOW)).toBe(false);
    expect(isExpiredPending(entry({ createdAt: ago(30 * DAY) }), NOW)).toBe(true);
  });

  it('never expires a confirmed entry', () => {
    expect(isExpiredPending(entry({ status: 'verified', createdAt: ago(400 * DAY) }), NOW)).toBe(
      false,
    );
  });
});

describe('registration decisions', () => {
  it('creates a new entry and sends a verify link', () => {
    expect(decideRegistration({ existing: null, suppressed: false, now: NOW })).toEqual({
      action: 'create',
      replacesExpired: false,
      sendVerification: true,
    });
  });

  it('stores and sends nothing for a suppressed address, known or not', () => {
    for (const existing of [null, entry(), entry({ status: 'verified' })]) {
      expect(decideRegistration({ existing, suppressed: true, now: NOW })).toEqual({
        action: 'none',
        reason: 'suppressed',
      });
    }
  });

  it('resends to a pending duplicate once the window has passed, and only then', () => {
    expect(
      decideRegistration({
        existing: entry({ lastEmailAt: ago(11 * MIN) }),
        suppressed: false,
        now: NOW,
      }),
    ).toEqual({ action: 'resend_verification' });
    expect(
      decideRegistration({
        existing: entry({ lastEmailAt: ago(2 * MIN) }),
        suppressed: false,
        now: NOW,
      }),
    ).toEqual({ action: 'none', reason: 'throttled' });
  });

  it.each(['verified', 'invited', 'joined'] as const)(
    'changes nothing for a %s duplicate',
    (status) => {
      expect(
        decideRegistration({
          existing: entry({ status, lastEmailAt: null }),
          suppressed: false,
          now: NOW,
        }),
      ).toEqual({
        action: 'none',
        reason: 'already_confirmed',
      });
    },
  );

  it('replaces a pending entry past retention instead of resending to it', () => {
    expect(
      decideRegistration({
        existing: entry({ createdAt: ago(31 * DAY), lastEmailAt: ago(MIN) }),
        suppressed: false,
        now: NOW,
      }),
    ).toEqual({ action: 'create', replacesExpired: true, sendVerification: true });
  });

  it('never carries consent: no decision contains a consent change', () => {
    const decisions = [
      decideRegistration({ existing: null, suppressed: false, now: NOW }),
      decideRegistration({ existing: entry({ lastEmailAt: null }), suppressed: false, now: NOW }),
      decideRegistration({ existing: entry({ status: 'verified' }), suppressed: false, now: NOW }),
    ];
    for (const d of decisions) expect(Object.keys(d)).not.toContain('marketingOptIn');
  });
});
