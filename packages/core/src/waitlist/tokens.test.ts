import {
  WaitlistTokenPurposeSchema,
  type WaitlistStatus,
  type WaitlistTokenPurpose,
} from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { checkToken, tokenExpiresAt, type StoredToken } from './tokens';

const ISSUED = new Date('2026-12-01T10:00:00.000Z');
const at = (ms: number) => new Date(ISSUED.getTime() + ms);
const HOUR = 3_600_000;

const issue = (purpose: WaitlistTokenPurpose, usedAt: Date | null = null): StoredToken => ({
  purpose,
  expiresAt: tokenExpiresAt(purpose, ISSUED),
  usedAt,
});

describe('token expiry', () => {
  it('sets the planned lifetimes', () => {
    expect(tokenExpiresAt('verify', ISSUED)).toEqual(at(24 * HOUR));
    expect(tokenExpiresAt('delete', ISSUED)).toEqual(at(HOUR));
    expect(tokenExpiresAt('invite', ISSUED)).toEqual(at(7 * 24 * HOUR));
    expect(tokenExpiresAt('manage', ISSUED)).toBeNull();
  });

  it.each([
    ['verify', 24 * HOUR, 'pending'],
    ['delete', HOUR, 'verified'],
    ['invite', 7 * 24 * HOUR, 'invited'],
  ] as const)('%s works 1 ms before expiry and not at or after it', (purpose, ttl, status) => {
    expect(checkToken(issue(purpose), purpose, status, at(ttl - 1))).toEqual({
      ok: true,
      consume: true,
    });
    expect(checkToken(issue(purpose), purpose, status, at(ttl))).toEqual({
      ok: false,
      reason: 'expired',
    });
    expect(checkToken(issue(purpose), purpose, status, at(ttl + 1))).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('keeps a manage token working indefinitely and reusable', () => {
    const years = at(5 * 365 * 24 * HOUR);
    expect(checkToken(issue('manage'), 'manage', 'verified', years)).toEqual({
      ok: true,
      consume: false,
    });
  });

  it('fails closed when an expiring purpose has no expiry recorded', () => {
    const broken: StoredToken = { purpose: 'verify', expiresAt: null, usedAt: null };
    expect(checkToken(broken, 'verify', 'pending', ISSUED)).toEqual({
      ok: false,
      reason: 'expired',
    });
  });
});

describe('token purpose, use and status', () => {
  const purposes = WaitlistTokenPurposeSchema.options;

  it.each(purposes.flatMap((p) => purposes.filter((q) => q !== p).map((q) => [p, q] as const)))(
    'a %s token is never accepted as %s',
    (actual, expected) => {
      for (const status of ['pending', 'verified', 'invited', 'joined'] as WaitlistStatus[]) {
        expect(checkToken(issue(actual), expected, status, ISSUED)).toEqual({
          ok: false,
          reason: 'wrong_purpose',
        });
      }
    },
  );

  it('rejects a used or superseded token, single-use or not', () => {
    for (const p of purposes) {
      const status: WaitlistStatus =
        p === 'verify' ? 'pending' : p === 'invite' ? 'invited' : 'verified';
      expect(checkToken(issue(p, ISSUED), p, status, ISSUED)).toEqual({
        ok: false,
        reason: 'used',
      });
    }
  });

  it('rejects an unknown token or a missing entry the same way', () => {
    expect(checkToken(null, 'verify', 'pending', ISSUED)).toEqual({
      ok: false,
      reason: 'not_found',
    });
    expect(checkToken(issue('verify'), 'verify', null, ISSUED)).toEqual({
      ok: false,
      reason: 'not_found',
    });
  });

  it.each([
    ['verify', ['pending']],
    ['manage', ['verified', 'invited', 'joined']],
    ['delete', ['pending', 'verified', 'invited', 'joined']],
    ['invite', ['invited']],
  ] as const)('a %s token acts only on %j entries', (purpose, allowed) => {
    for (const status of ['pending', 'verified', 'invited', 'joined'] as WaitlistStatus[]) {
      const ok = checkToken(issue(purpose), purpose, status, ISSUED).ok;
      expect(ok).toBe((allowed as readonly string[]).includes(status));
    }
  });
});
