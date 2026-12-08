import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { knownCategoryOf } from './categories';
import { securityManifest } from './manifest';

/*
 * C2-E: every security case a stack does not test says why, in one of three kinds a person can
 * act on (not applicable / untested / unsupported behavior). No reason falls into a kind by
 * default: a new reason must be classified on purpose.
 */

const STACKS = ['supabase', 'typescript', 'laravel'] as const;

describe('security case categories', () => {
  for (const stack of STACKS)
    it(`${stack}: every unsupported case has a deliberate category`, () => {
      const contracts = [
        ...[...SAMPLES, ...UNFAMILIAR].map((s) => compileSample(s, stack)),
        ...GRANT_FIXTURES.map((fx) => withConfirmedGrants(fx, compileSample(fx.sample, stack))),
      ];
      const unknown = new Set<string>();
      let unsupported = 0;
      for (const c of contracts)
        for (const kase of securityManifest(c, stack, 1, 'test').cases)
          for (const e of kase.evidence.filter((x) => x.status === 'unsupported')) {
            unsupported++;
            expect(e.category).toBeDefined();
            if (!knownCategoryOf(e.reason ?? '')) unknown.add(e.reason ?? '(no reason)');
          }
      expect(unsupported).toBeGreaterThan(0);
      expect([...unknown]).toEqual([]);
    });
});
