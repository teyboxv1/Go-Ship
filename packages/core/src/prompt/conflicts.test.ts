import { describe, expect, it } from 'vitest';
import type { BuildSpecContent } from '@go-ship/schemas';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { conflictsText, findSpecConflicts } from './conflicts';

const item = (text: string) =>
  ({ id: text, text, status: 'confirmed', source: 'user', priority: null }) as never;
const spec = (description: string, cannot: string[] = []) =>
  ({
    roles: [{ name: 'Traveler', description, can: ['Search flights'], cannot }],
  }) as unknown as BuildSpecContent;

describe('findSpecConflicts', () => {
  it('flags a spec that requires sign-in when the Blueprint allows guest booking', () => {
    const bp = {
      ...emptyBlueprint(),
      userFlows: [item('Checkout allows guest booking without logging in or signing up')],
    };
    const cs = findSpecConflicts(
      bp,
      spec('Browsing works without sign-in; checkout requires sign-in.'),
    );
    expect(cs).toHaveLength(1);
    expect(cs[0]!.topic).toBe('Guest checkout');
    expect(conflictsText(cs)).toContain('Guests can check out');
  });

  it('reads "Cannot: check out without signing in" as sign-in required', () => {
    const bp = { ...emptyBlueprint(), constraints: [item('Guest checkout is allowed')] };
    expect(
      findSpecConflicts(bp, spec('A shopper.', ['Check out without signing in'])),
    ).toHaveLength(1);
  });

  it('flags guest checkout in the spec when the Blueprint requires sign-in', () => {
    const bp = { ...emptyBlueprint(), userFlows: [item('Customers must sign in before checkout')] };
    const s = {
      roles: [{ name: 'Shopper', description: 'Can place guest orders.', can: [], cannot: [] }],
    };
    expect(findSpecConflicts(bp, s as unknown as BuildSpecContent)[0]!.topic).toBe(
      'Sign-in before checkout',
    );
  });

  it('is quiet when both agree or there is no spec', () => {
    const bp = { ...emptyBlueprint(), userFlows: [item('Guest checkout allowed')] };
    expect(findSpecConflicts(bp, spec('Can check out as a guest.'))).toEqual([]);
    expect(findSpecConflicts(bp, null)).toEqual([]);
  });
});
