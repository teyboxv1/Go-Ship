import { WaitlistStatusSchema, type WaitlistStatus } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { isConfirmed, nextStatus, type WaitlistTransition } from './status';

const STATUSES = WaitlistStatusSchema.options;
const TRANSITIONS: WaitlistTransition[] = ['verify', 'invite', 'join'];
const LEGAL: Record<string, WaitlistStatus> = {
  'pending:verify': 'verified',
  'verified:invite': 'invited',
  'invited:join': 'joined',
};

describe('waitlist lifecycle', () => {
  const pairs = STATUSES.flatMap((from) => TRANSITIONS.map((t) => [from, t] as const));

  it('covers every status and transition pair (12)', () => {
    expect(pairs).toHaveLength(12);
  });

  it.each(pairs)('%s --%s-->', (from, transition) => {
    const expected = LEGAL[`${from}:${transition}`];
    const result = nextStatus(from, transition);
    if (expected) expect(result).toEqual({ ok: true, status: expected });
    else expect(result).toEqual({ ok: false, reason: 'invalid_transition', from, transition });
  });

  it('has no way back and no way to skip verification', () => {
    expect(nextStatus('pending', 'invite').ok).toBe(false);
    expect(nextStatus('pending', 'join').ok).toBe(false);
    expect(nextStatus('verified', 'verify').ok).toBe(false);
    expect(nextStatus('joined', 'verify').ok).toBe(false);
  });

  it('counts only pending as unconfirmed', () => {
    expect(STATUSES.filter(isConfirmed)).toEqual(['verified', 'invited', 'joined']);
  });
});
