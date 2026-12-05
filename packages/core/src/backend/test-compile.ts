import type {
  BackendContent,
  BackendContractContent,
  ContractTarget,
  ToolProfile,
} from '@go-ship/schemas';
import { allowsGuestCheckout } from '../prompt/conflicts';
import { capabilityProfile } from './capabilities';
import { compileContract } from './contract';
import { buildBackendPack } from './pack';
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

/** The backend pack of a compiled contract (tests pass the content and a tool profile). */
export const packOf = (c: BackendContractContent, content: BackendContent, tool: ToolProfile) =>
  buildBackendPack({
    contract: c,
    content,
    tool,
    projectName: 'Test',
    revision: 1,
  });
