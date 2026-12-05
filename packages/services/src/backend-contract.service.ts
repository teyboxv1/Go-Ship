import { promptHash } from '@go-ship/ai';
import {
  CONTRACT_COMPILER_VERSION,
  allowsGuestCheckout,
  capabilityProfile,
  compileContract,
  contractBlocked,
  contractSkeleton,
  draftContext,
  availableStacks,
  selectStack,
  stackInfo,
  securityUpdateOf,
  upgradeContract,
  validateContract,
} from '@go-ship/core';
import {
  BackendContractContentSchema,
  ContractDraftAiOutputSchema,
  type BackendContract,
  type BackendContractContent,
  type CapabilityProfile,
  type ContractDraftAiOutput,
} from '@go-ship/schemas';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';
import { validateSql } from './backend-sql-gate';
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

/** Every input of the contract's cache basis, computed by code (no AI). */
async function contractInputs(ctx: ServiceContext, projectId: string, toolId?: string) {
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
  const inputs = {
    spec: spec.basis,
    caps,
    selection,
    guestAllowed,
    toolBackend: tool.backend ?? null,
    prompt: promptHash('backend-contract'),
  };
  return { project, tool, blueprint, spec, caps, selection, guestAllowed, inputs };
}

/** The cache basis a contract of this project would have under `compiler` (tests and upgrades). */
export async function backendContractBasis(
  ctx: ServiceContext,
  projectId: string,
  compiler: string,
  toolId?: string,
) {
  const { inputs } = await contractInputs(ctx, projectId, toolId);
  return hash({ ...inputs, compiler });
}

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
  const { project, tool, blueprint, spec, caps, selection, guestAllowed, inputs } =
    await contractInputs(ctx, projectId, toolId);
  const basis = hash({ ...inputs, compiler: CONTRACT_COMPILER_VERSION });
  const latest = ctx.repos.backendContracts.latest(project.id);
  if (latest?.basis === basis) return latest;
  // Only the compiler changed (C0 task 8): re-validate the stored contract, no AI call.
  if (latest && latest.basis === hash({ ...inputs, compiler: latest.compilerVersion })) {
    const { content } = upgradeContract(
      BackendContractContentSchema.parse(latest),
      latest.revision,
    );
    return save(ctx, project.id, latest, basis, BackendContractContentSchema.parse(content));
  }

  const skeleton = contractSkeleton(spec);
  const facts = {
    language: project.language,
    tool: tool.name,
    target: selection.target === 'none' ? '' : TARGET_TEXT[selection.target],
    projectName: project.input.name,
    summary: blueprint.summary,
    ...draftContext(skeleton.entities, skeleton.roles, spec),
    journeys: blueprint.journeys
      .filter((j) => j.status !== 'rejected')
      .map((j) => `${j.role}: ${j.steps.map((s) => s.label).join(' → ')}`),
    capabilities: capabilityLine(caps),
    guestAllowed,
  };
  // The 12 validation passes: mechanical fixes applied, judgment items and failures recorded;
  // the previous revision is the baseline for schema-change safety (pass 11).
  const build = (draft: ContractDraftAiOutput) =>
    BackendContractContentSchema.parse(
      validateContract(compileContract({ spec, caps, selection, guestAllowed, draft }), latest),
    );
  // No backend needed (or none possible): no AI call, an empty draft compiles to a structure-only contract.
  if (selection.target === 'none') return save(ctx, project.id, latest, basis, build(EMPTY_DRAFT));
  const draft = ContractDraftAiOutputSchema.parse(await ctx.ai.contractDraft(facts));
  let content = build(draft);
  // A draft that fails a check gets ONE repair try with the failed checks, before the user ever
  // sees "blocked" (the S4 dead end: unknown columns in a query → no phases).
  const failed = contractBlocked(content);
  if (failed.length) {
    const repaired = ContractDraftAiOutputSchema.parse(
      await ctx.ai.contractDraft({
        ...facts,
        repair: { failed: failed.map((f) => f.message), previous: JSON.stringify(draft, null, 2) },
      }),
    );
    const second = build(repaired);
    if (contractBlocked(second).length <= failed.length) content = second;
  }
  return save(ctx, project.id, latest, basis, content);
}

const EMPTY_DRAFT: ContractDraftAiOutput = {
  operations: [],
  invariants: [],
  stateMachines: [],
  queryPatterns: [],
  ownership: [],
  checks: [],
  derived: [],
};

function save(
  ctx: ServiceContext,
  projectId: string,
  latest: BackendContract | null,
  basis: string,
  content: BackendContractContent,
): BackendContract {
  const contract: BackendContract = {
    ...content,
    projectId,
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
        // C0 task 9: set when this revision was upgraded without AI and access narrowed.
        ...(securityUpdateOf(contract) ? { securityUpdate: securityUpdateOf(contract) } : {}),
        // C0 task 7: the migration and pgTAP run on a throwaway Postgres (local MCP only).
        sqlValidation: await validateSql(ctx, contract),
      };
    },
  );
}
