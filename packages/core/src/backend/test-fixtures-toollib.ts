import {
  ContractDraftAiCallSchema,
  type BackendContractContent,
  type ContractDraftAiCall,
} from '@go-ship/schemas';
import toollib from './__fixtures__/v1/toollib-draft.json';
import { allowsGuestCheckout } from '../prompt/conflicts';
import { capabilityProfile } from './capabilities';
import { compileContract } from './contract';
import { confirmed } from './grants/test-grants';
import { bp } from './test-fixture-helpers';
import { validateContract } from './validate';

/*
 * The Tool Library's real stored draft, compiled offline, with every permission a role holds
 * confirmed (tests only: in the product only the owner confirms). People borrow each other's tools,
 * so one table has two parties and a calendar shows dates of other people's bookings.
 */

type Target = 'typescript' | 'laravel' | 'supabase';
const spec = toollib.spec as Parameters<typeof compileContract>[0]['spec'];
const blueprint = bp(toollib.summary, toollib.features);

export function toolLibrary(
  target: Target = 'typescript',
  /** The draft with other words (a renamed operation), to see what stays the same. */
  edit: (draft: ContractDraftAiCall) => ContractDraftAiCall = (d) => d,
): BackendContractContent {
  const compiled = compileContract({
    spec,
    caps: capabilityProfile(blueprint, spec, null),
    selection: { target, reasons: [], blocked: [] },
    guestAllowed: allowsGuestCheckout(blueprint),
    draft: edit(ContractDraftAiCallSchema.parse(toollib.draft)),
  });
  const draft = validateContract(compiled);
  const grants = draft.grants.map((g) =>
    g.source.kind === 'draft' && g.status === 'proposed' ? confirmed(draft, g, 'owner') : g,
  );
  return validateContract({ ...draft, grants });
}
