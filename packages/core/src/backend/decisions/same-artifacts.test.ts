import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileRpcs } from '../compile';
import { compileSample } from '../test-compile';
import { barberGrants, barberRevoked, withConfirmedGrants } from '../test-fixtures-grants';
import { chainOf, decide, heldOf, type Choice } from './test-decide';
import { decisionViews } from './view';

/*
 * C2-E: decisions made through the review produce the same generated backend as the grant
 * fixtures whose packs CI runs on every stack (barber-grants, barber-revoked), so that evidence
 * covers this path. Only the provenance differs (who decided, and when).
 */

const YES: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };
const STACKS = ['supabase', 'typescript', 'laravel'] as const;

const shape = (c: BackendContractContent) => ({
  policies: c.policies,
  held: heldOf(c),
  activated: c.grantActivated,
  rpcs: compileRpcs(c).map((r) => r.operation),
});

describe('decisions generate what the CI grant fixtures generate', () => {
  for (const stack of STACKS)
    it(`${stack}: confirming, then revoking, matches barber-grants and barber-revoked`, () => {
      const base = compileSample(barberGrants.sample, stack);
      // Only what the review shows: a proposal no operation needs is not asked (it grants nothing).
      const shown = new Set(decisionViews(base).map((d) => d.grant));
      const ids = barberGrants
        .decide(base)
        .map((g) => g.id)
        .filter((id) => shown.has(id));
      const on = decide(chainOf(base), ...ids.map((id) => [id, YES] as [string, Choice]));
      expect(shape(on.latest)).toEqual(shape(withConfirmedGrants(barberGrants, base)));
      const off = decide(on, ...ids.map((id) => [id, { choice: 'revoke' }] as [string, Choice]));
      expect(shape(off.latest)).toEqual(shape(withConfirmedGrants(barberRevoked, base)));
    });
});
