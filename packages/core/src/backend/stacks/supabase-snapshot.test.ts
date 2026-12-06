import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../../prompt/conflicts';
import { capabilityProfile } from '../capabilities';
import { compileBackendFiles } from '../compile';
import { compileContract } from '../contract';
import { SUPABASE } from '../test-fixture-helpers';
import { SAMPLES } from '../test-fixtures';
import { validateContract } from '../validate';

/*
 * Guard for the stack refactor (ADR 003, S1): the Supabase files for the samples must stay byte
 * for byte what they were. Updated once by C1 checkpoint C (versioned migrations): the SQL inside
 * the r1 baseline was verified byte-identical to the former 0001_backend_contract.sql body; only
 * its file name, the ledger wrapper and the adopt / installed files are new (see the artifact diff).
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
