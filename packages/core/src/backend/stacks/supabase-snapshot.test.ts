import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../../prompt/conflicts';
import { capabilityProfile } from '../capabilities';
import { compileBackendFiles } from '../compile';
import { compileContract } from '../contract';
import { SUPABASE } from '../test-fixture-helpers';
import { SAMPLES } from '../test-fixtures';
import { validateContract } from '../validate';

/*
 * Guard for the stack refactor (ADR 003, S1): the Supabase files for the five samples must stay
 * byte for byte what they were before the emitter interface existed.
 */

describe('Supabase output is unchanged by the stack refactor', () => {
  for (const s of SAMPLES)
    it(s.name, () => {
      const caps = capabilityProfile(s.blueprint, s.spec, null);
      const contract = validateContract(
        compileContract({
          spec: s.spec,
          caps,
          selection: SUPABASE,
          guestAllowed: allowsGuestCheckout(s.blueprint),
          draft: s.draft,
        }),
      );
      expect(compileBackendFiles(contract)).toMatchSnapshot();
    });
});
