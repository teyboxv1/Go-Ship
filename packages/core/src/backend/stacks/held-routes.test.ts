import { backendContent } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { marketplaceSellers } from '../test-fixtures-seller';
import { HELD_ROUTES_PATH } from './held-routes';
import { emitterFor } from '.';

/* C0: own-server stacks ship the routes of held operations so their tests prove none is served. */

const heldOf = (target: 'typescript' | 'laravel' | 'supabase') => {
  const c = compileSample(marketplaceSellers, target);
  const files = emitterFor(target)!.files(c, 1, backendContent.runtime);
  return { c, files, held: files.find((f) => f.path === HELD_ROUTES_PATH) };
};

describe('held routes file (C0)', () => {
  it.each(['typescript', 'laravel'] as const)(
    '%s: lists the held routes (browseListings; C2-D: makeOffer), which the runtime contract does not serve',
    (target) => {
      const { files, held } = heldOf(target);
      expect(JSON.parse(held!.content)).toEqual([
        { id: 'browseListings', method: 'GET', path: '/api/v1/browse-listings' },
        // C2-D: buyers may not read listings (R1 is not enforceable yet), so an offer could name
        // any listing, a draft one included: held.
        { id: 'makeOffer', method: 'POST', path: '/api/v1/make-offer' },
      ]);
      const contractFile = files.find((f) => f.path.endsWith('contract.json'))!;
      const ops = JSON.parse(contractFile.content).operations as { id: string }[];
      expect(ops.map((o) => o.id)).not.toContain('browseListings');
      expect(ops.map((o) => o.id)).not.toContain('makeOffer');
    },
  );

  it('supabase gets no held routes file (no HTTP routes; its pgTAP covers RLS and RPCs)', () => {
    expect(heldOf('supabase').held).toBeUndefined();
  });
});
