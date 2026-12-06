import {
  allowsGuestCheckout,
  availableStacks,
  capabilityProfile,
  selectStack,
} from '@go-ship/core';
import type { CapabilityProfile } from '@go-ship/schemas';
import type { ContractBasisInputs } from './backend-contract-basis';
import type { ServiceContext } from './context';
import { loadSpecContext } from './spec-context';

/* What the Backend Contract is built from, computed by code (no AI). */

export const TARGET_TEXT = {
  supabase:
    'Supabase (managed Postgres with row-level security, database functions and edge functions)',
  typescript: 'your own TypeScript API server + Postgres',
  laravel: 'a Laravel server + Postgres',
  builtin: "the tool's built-in database",
  none: 'no backend',
} as const;

export const capabilityLine = (caps: CapabilityProfile) =>
  Object.entries(caps)
    .filter(([, c]) => c.level !== 'none')
    .map(([k, c]) => `${k}: ${c.level}`)
    .join(', ');

/** Every input of the contract's cache basis, computed by code (no AI). */
export async function contractInputs(ctx: ServiceContext, projectId: string, toolId?: string) {
  const { project, tool, tech, blueprint, decisions, spec } = await loadSpecContext(
    ctx,
    projectId,
    toolId,
  );
  const caps = capabilityProfile(blueprint, spec, tech, project.input.projectType);
  const selection = selectStack({
    caps,
    tool,
    tech,
    rules: ctx.content.backend.stackRules,
    language: project.language,
    available: availableStacks(),
  });
  const guestAllowed = allowsGuestCheckout(blueprint, decisions);
  const inputs: ContractBasisInputs = {
    spec: spec.basis,
    caps,
    selection,
    guestAllowed,
    toolBackend: tool.backend ?? null,
  };
  return { project, tool, blueprint, spec, caps, selection, guestAllowed, inputs };
}
