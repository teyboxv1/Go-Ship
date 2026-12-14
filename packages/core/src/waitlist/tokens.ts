import type { WaitlistStatus, WaitlistTokenPurpose } from '@go-ship/schemas';
import { DELETE_TOKEN_TTL_MS, INVITE_TOKEN_TTL_MS, VERIFY_TOKEN_TTL_MS } from './policy';

/*
 * Token rules. Generating the 32 random bytes, hashing them (SHA-256) and comparing hashes are
 * infrastructure work (M5 adapters, M4 lookup by hash). This module only decides, for a token
 * that was found, whether it may be used now.
 */
export interface TokenPolicy {
  /** Lifetime from issue; null = no expiry (only `manage`). */
  readonly ttlMs: number | null;
  /** Spent by its first successful use. */
  readonly singleUse: boolean;
  /** Entry statuses in which the token can act. */
  readonly validFor: readonly WaitlistStatus[];
}

const CONFIRMED: readonly WaitlistStatus[] = ['verified', 'invited', 'joined'];

export const TOKEN_POLICIES: Readonly<Record<WaitlistTokenPurpose, TokenPolicy>> = {
  verify: { ttlMs: VERIFY_TOKEN_TTL_MS, singleUse: true, validFor: ['pending'] },
  /** Long-lived link for preferences and unsubscribe; issued when the address is verified. */
  manage: { ttlMs: null, singleUse: false, validFor: CONFIRMED },
  delete: { ttlMs: DELETE_TOKEN_TTL_MS, singleUse: true, validFor: ['pending', ...CONFIRMED] },
  /** M7 only. */
  invite: { ttlMs: INVITE_TOKEN_TTL_MS, singleUse: true, validFor: ['invited'] },
};

/**
 * Rotation: an entry has at most one live token per purpose. Issuing a token supersedes every
 * earlier one of the same purpose (M4 marks them used in the same statement), so only the newest
 * link works. For `manage` this is how the long-lived token is rotated.
 */
export const ONE_LIVE_TOKEN_PER_PURPOSE = true;

/** When a token issued at `issuedAt` stops working; null if it never expires. */
export function tokenExpiresAt(purpose: WaitlistTokenPurpose, issuedAt: Date): Date | null {
  const ttl = TOKEN_POLICIES[purpose].ttlMs;
  return ttl === null ? null : new Date(issuedAt.getTime() + ttl);
}

/** A token row as the repository returns it (never the raw token). */
export interface StoredToken {
  readonly purpose: WaitlistTokenPurpose;
  readonly expiresAt: Date | null;
  /** Set when used or superseded. */
  readonly usedAt: Date | null;
}

export type TokenRejection = 'not_found' | 'wrong_purpose' | 'used' | 'expired' | 'status_mismatch';
export type TokenCheck = { ok: true; consume: boolean } | { ok: false; reason: TokenRejection };

/**
 * Whether `token` may be used now for `expected` on an entry in `status`.
 * - A token of another purpose is never accepted, even if otherwise valid.
 * - Expiry is exclusive: at exactly `expiresAt` the token is already expired.
 * - A purpose that must expire but has no `expiresAt` is treated as expired (fail closed).
 * - `consume` says whether the caller must mark it used, atomically with the effect (M4).
 */
export function checkToken(
  token: StoredToken | null,
  expected: WaitlistTokenPurpose,
  status: WaitlistStatus | null,
  now: Date,
): TokenCheck {
  if (token === null || status === null) return { ok: false, reason: 'not_found' };
  if (token.purpose !== expected) return { ok: false, reason: 'wrong_purpose' };
  if (token.usedAt !== null) return { ok: false, reason: 'used' };
  const policy = TOKEN_POLICIES[expected];
  const mustExpire = policy.ttlMs !== null;
  if (token.expiresAt === null ? mustExpire : now.getTime() >= token.expiresAt.getTime()) {
    return { ok: false, reason: 'expired' };
  }
  if (!policy.validFor.includes(status)) return { ok: false, reason: 'status_mismatch' };
  return { ok: true, consume: policy.singleUse };
}
