import { promptHash } from '@go-ship/ai';
import {
  CONTRACT_COMPILER_VERSION,
  allowsGuestCheckout,
  capabilityProfile,
  compileContract,
  contractSkeleton,
  draftContext,
  availableStacks,
  selectStack,
  stackInfo,
  validateContract,
} from '@go-ship/core';
import {
  BackendContractContentSchema,
  ContractDraftAiOutputSchema,
  type BackendContract,
  type CapabilityProfile,
} from '@go-ship/schemas';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';
import { isTechnical } from './tech-context';
import { loadSpecContext } from './spec-context';

export const PlanBackendInputSchema = z.object({
  projectId: z.string().min(1),
  /** Overrides the project's selected tool. */
  toolId: z.string().optional(),
});

const TARGET_TEXT = {
  supabase:
    'Supabase (managed Postgres with row-level security, database functions and edge functions)',
  typescript: 'your own TypeScript API server + Postgres',
  laravel: 'a Laravel server + Postgres',
  builtin: "the tool's built-in database",
  none: 'no backend',
} as const;

const hash = (x: unknown) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

const capabilityLine = (caps: CapabilityProfile) =>
  Object.entries(caps)
    .filter(([, c]) => c.level !== 'none')
    .map(([k, c]) => `${k}: ${c.level}`)
    .join(', ');

/**
 * Phase 2, B1: the project's Backend Contract. Capabilities and target are computed by code; one
 * AI call drafts operations, invariants, state machines, query patterns and ownership; the rest is
 * compiled deterministically. Cached by a basis of every input (spec, capabilities, target, tool
 * backend facts, prompt template, compiler version); a changed basis adds a new revision.
 */
export async function ensureBackendContract(
  ctx: ServiceContext,
  projectId: string,
  toolId?: string,
): Promise<BackendContract> {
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
  const basis = hash({
    spec: spec.basis,
    caps,
    selection,
    guestAllowed,
    toolBackend: tool.backend ?? null,
    prompt: promptHash('backend-contract'),
    compiler: CONTRACT_COMPILER_VERSION,
  });
  const latest = ctx.repos.backendContracts.latest(project.id);
  if (latest?.basis === basis) return latest;

  const skeleton = contractSkeleton(spec);
  // No backend needed (or none possible): no AI call, an empty draft compiles to a structure-only contract.
  const draft =
    selection.target === 'none'
      ? {
          operations: [],
          invariants: [],
          stateMachines: [],
          queryPatterns: [],
          ownership: [],
          checks: [],
          derived: [],
        }
      : ContractDraftAiOutputSchema.parse(
          await ctx.ai.contractDraft({
            language: project.language,
            tool: tool.name,
            target: TARGET_TEXT[selection.target],
            projectName: project.input.name,
            summary: blueprint.summary,
            ...draftContext(skeleton.entities, skeleton.roles, spec),
            journeys: blueprint.journeys
              .filter((j) => j.status !== 'rejected')
              .map((j) => `${j.role}: ${j.steps.map((s) => s.label).join(' → ')}`),
            capabilities: capabilityLine(caps),
            guestAllowed,
          }),
        );

  // The 12 validation passes: mechanical fixes applied, judgment items and failures recorded;
  // the previous revision is the baseline for schema-change safety (pass 11).
  const content = BackendContractContentSchema.parse(
    validateContract(compileContract({ spec, caps, selection, guestAllowed, draft }), latest),
  );
  const contract: BackendContract = {
    ...content,
    projectId: project.id,
    revision: (latest?.revision ?? 0) + 1,
    basis,
    createdAt: ctx.now(),
  };
  ctx.repos.backendContracts.insert(contract);
  return contract;
}

/** MCP/API edge: plan the backend (target, reasons, blocked decisions, contract) for a project. */
export function planBackend(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(PlanBackendInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'backend',
      action: 'plan_backend',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    async () => {
      const contract = await ensureBackendContract(ctx, input.projectId, input.toolId);
      const project = requireProject(ctx, input.projectId);
      const tool = ctx.content.toolProfiles.find(
        (t) => t.id === (input.toolId ?? project.targetTool),
      );
      return {
        contract,
        ...(tool
          ? {
              stack: stackInfo(
                contract,
                ctx.content.backend.stackRules,
                project.language,
                tool,
                isTechnical(ctx, project),
              ),
            }
          : {}),
        history: ctx.repos.backendContracts.history(input.projectId),
      };
    },
  );
}
