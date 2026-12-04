import type { ContractTarget } from '@go-ship/schemas';
import { allowsGuestCheckout } from '../prompt/conflicts';
import { capabilityProfile } from './capabilities';
import { compileContract } from './contract';
import type { Sample } from './test-fixtures';
import { validateContract } from './validate';

/** A sample compiled and validated as the service does it (tests only). */
export const compileSample = (s: Sample, target: ContractTarget = 'supabase') =>
  validateContract(
    compileContract({
      spec: s.spec,
      caps: capabilityProfile(s.blueprint, s.spec, null),
      selection: { target, reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
