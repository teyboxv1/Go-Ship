import {
  CONTRACT_COMPILER_VERSION,
  compileContract,
  contractBlocked,
  contractSkeleton,
  draftContext,
  planRecompile,
  reconstructDraft,
  upgradeContract,
  validateContract,
  withSelection,
} from '@go-ship/core';
import {
  BackendContractContentSchema,
  ContractDraftAiCallSchema,
  type BackendContract,
  type BackendContractContent,
  type ContractDraftAiOutput,
  type StoredContractDraft,
} from '@go-ship/schemas';
import { contractPromptHashes } from '@go-ship/ai';
import { currentBasis, legacyBasis } from './backend-contract-basis';
import type { ServiceContext } from './context';
import { TARGET_TEXT, capabilityLine, contractInputs } from './backend-contract-inputs';

/**
 * The pre-C1 cache basis a contract of this project would have had under `compiler` and `prompt`
 * (default: the current prompt). Tests use it to store rows as Go Ship stored them before C1.
 */
export async function backendContractBasis(
  ctx: ServiceContext,
  projectId: string,
  compiler: string,
  toolId?: string,
  prompt?: string,
) {
  const { inputs } = await contractInputs(ctx, projectId, toolId);
  return legacyBasis(inputs, prompt ?? currentBasis(inputs, compiler).promptHash, compiler);
}

/**
 * The C1-and-later bases (compile and AI) a contract of this project has under an earlier prompt
 * of the lineage and the current compiler. Tests use it to store rows as a past checkpoint did.
 */
export async function backendContractBasesUnder(
  ctx: ServiceContext,
  projectId: string,
  prompt: string,
): Promise<{ basis: string; aiBasis: string }> {
  const { inputs } = await contractInputs(ctx, projectId);
  const now = currentBasis(inputs, CONTRACT_COMPILER_VERSION);
  const i = contractPromptHashes().indexOf(prompt);
  if (i < 0) throw new Error(`Prompt ${prompt} is not in the backend-contract lineage.`);
  return { basis: now.compileBases[i]!, aiBasis: now.aiBases[i]! };
}

/**
 * Phase 2, B1: the project's Backend Contract. Capabilities and target are computed by code; one
 * AI call drafts operations, invariants, state machines, query patterns and ownership; the rest is
 * compiled deterministically. C1: the draft is stored with each revision. A new AI draft is made
 * only when the AI basis changes (spec, capabilities, target, tool backend facts, prompt); a change
 * of compiler or stack selection alone recompiles from the stored draft, without AI.
 */
export async function ensureBackendContract(
  ctx: ServiceContext,
  projectId: string,
  toolId?: string,
): Promise<BackendContract> {
  const { project, tool, blueprint, spec, caps, selection, guestAllowed, inputs } =
    await contractInputs(ctx, projectId, toolId);
  const now = currentBasis(inputs, CONTRACT_COMPILER_VERSION);
  const stored = ctx.repos.backendContracts.latestWithDraft(project.id);
  const latest = stored?.contract ?? null;
  const at = (draft: StoredContractDraft) => ({ draft, aiBasis: now.aiBasis });
  const plan = planRecompile(
    stored && {
      ...stored,
      basis: stored.contract.basis,
      compilerVersion: stored.contract.compilerVersion,
    },
    now,
  );
  if (plan.kind === 'cached' && latest) return latest;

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
  const next = (latest?.revision ?? 0) + 1;
  // C2-C: every stored revision (server-written, never updated) is the grant-activation history.
  const earlier = latest ? ctx.repos.backendContracts.before(project.id, next) : [];
  const build = (draft: ContractDraftAiOutput) =>
    BackendContractContentSchema.parse(
      validateContract(
        compileContract({ spec, caps, selection, guestAllowed, draft }),
        latest,
        earlier,
      ),
    );
  const keep = (content: BackendContractContent, draft: StoredContractDraft) =>
    save(
      ctx,
      project.id,
      latest,
      now.compileBasis,
      BackendContractContentSchema.parse(content),
      at(draft),
    );

  // C1 stable recompilation: the AI inputs did not change, so no AI call.
  if (latest && plan.kind === 'from-draft') {
    const old = BackendContractContentSchema.parse(latest);
    return keep(upgradeContract(old, latest.revision, build(plan.draft.draft)).content, plan.draft);
  }
  if (latest && plan.kind === 'from-stored') {
    // C0 task 8 path (re-validate the stored contract); a row from before C1 gets its reconstruction.
    const old = withSelection(BackendContractContentSchema.parse(latest), selection);
    const draft =
      plan.reconstruct || !stored?.draft ? reconstructDraft(old, latest.revision) : stored.draft;
    return keep(upgradeContract(old, latest.revision, undefined, earlier).content, draft);
  }
  // No backend needed (or none possible): no AI call, an empty draft compiles to a structure-only contract.
  if (selection.target === 'none')
    return keep(build(EMPTY_DRAFT), {
      kind: 'empty',
      revision: next,
      reason: 'No backend needed.',
    });
  const draft = ContractDraftAiCallSchema.parse(await ctx.ai.contractDraft(facts));
  let content = build(draft);
  let used = draft;
  // A draft that fails a check gets ONE repair try with the failed checks, before the user ever
  // sees "blocked" (the S4 dead end: unknown columns in a query → no phases).
  const failed = contractBlocked(content);
  if (failed.length) {
    const repaired = ContractDraftAiCallSchema.parse(
      await ctx.ai.contractDraft({
        ...facts,
        repair: { failed: failed.map((f) => f.message), previous: JSON.stringify(draft, null, 2) },
      }),
    );
    const second = build(repaired);
    if (contractBlocked(second).length <= failed.length) {
      content = second;
      used = repaired;
    }
  }
  return keep(content, {
    kind: 'ai',
    promptHash: now.promptHash,
    model: ctx.ai.model,
    revision: next,
    draft: used,
  });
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
  meta: { draft: StoredContractDraft; aiBasis: string },
): BackendContract {
  const contract: BackendContract = {
    ...content,
    // C2-E: the decision log is append-only; a recompiled revision keeps the person's decisions.
    ...(content.decisionLog || latest?.decisionLog
      ? { decisionLog: content.decisionLog ?? latest?.decisionLog }
      : {}),
    projectId,
    revision: (latest?.revision ?? 0) + 1,
    basis,
    createdAt: ctx.now(),
  };
  ctx.repos.backendContracts.insert(contract, meta);
  return contract;
}
