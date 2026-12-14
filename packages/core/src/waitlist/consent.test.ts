import { describe, expect, it } from 'vitest';
import {
  changeMarketingConsent,
  maySendMarketing,
  maySendServiceEmail,
  registrationConsent,
  unsubscribeConsent,
} from './consent';

const V = '2026-12-01';

describe('registration consent', () => {
  it('records the notice only, when marketing is not chosen', () => {
    expect(registrationConsent(false, V)).toEqual({
      marketingOptIn: false,
      events: [{ kind: 'waitlist_notice', noticeVersion: V }],
    });
  });

  it('records a separate opt-in event when marketing is chosen', () => {
    expect(registrationConsent(true, V)).toEqual({
      marketingOptIn: true,
      events: [
        { kind: 'waitlist_notice', noticeVersion: V },
        { kind: 'marketing_opt_in', noticeVersion: V },
      ],
    });
  });

  it('refuses a missing or malformed notice version', () => {
    expect(() => registrationConsent(false, '')).toThrow(RangeError);
    expect(() => changeMarketingConsent(false, true, 'not a version')).toThrow(RangeError);
  });
});

describe('marketing consent changes', () => {
  it.each([
    [false, true, true, 'marketing_opt_in'],
    [true, false, false, 'marketing_opt_out'],
  ] as const)('%s → %s logs one %s event', (current, requested, result, kind) => {
    expect(changeMarketingConsent(current, requested, V)).toEqual({
      marketingOptIn: result,
      events: [{ kind, noticeVersion: V }],
    });
  });

  it.each([
    [false, undefined],
    [true, undefined],
    [false, false],
    [true, true],
  ] as const)('%s with request %s changes nothing and logs nothing', (current, requested) => {
    expect(changeMarketingConsent(current, requested, V)).toEqual({
      marketingOptIn: current,
      events: [],
    });
  });

  it('unsubscribe opts out at once and is idempotent', () => {
    expect(unsubscribeConsent(true, V)).toEqual({
      marketingOptIn: false,
      events: [{ kind: 'marketing_opt_out', noticeVersion: V }],
    });
    expect(unsubscribeConsent(false, V)).toEqual({ marketingOptIn: false, events: [] });
  });
});

describe('who may be emailed', () => {
  it('sends marketing only to confirmed, opted-in, unsuppressed entries', () => {
    expect(maySendMarketing({ status: 'verified', marketingOptIn: true, suppressed: false })).toBe(
      true,
    );
    expect(maySendMarketing({ status: 'joined', marketingOptIn: true, suppressed: false })).toBe(
      true,
    );
    expect(maySendMarketing({ status: 'pending', marketingOptIn: true, suppressed: false })).toBe(
      false,
    );
    expect(maySendMarketing({ status: 'verified', marketingOptIn: false, suppressed: false })).toBe(
      false,
    );
    expect(maySendMarketing({ status: 'verified', marketingOptIn: true, suppressed: true })).toBe(
      false,
    );
  });

  it('sends no email at all to a suppressed address', () => {
    expect(maySendServiceEmail({ suppressed: true })).toBe(false);
    expect(maySendServiceEmail({ suppressed: false })).toBe(true);
  });
});
