import {
  backendBundle,
  backendFolderName,
  buildBackendPack,
  DomainError,
  packManifest,
  ruleStatuses,
  zipFiles,
} from '@go-ship/core';
import type { ServiceContext } from './context';
import { ensureBackendContract } from './backend-contract.service';
import { PlanBackendInputSchema } from './backend-plan.service';
import type { DownloadFile } from './prompt-download.service';
import { logged, parseInput, requireProject } from './shared';
import { isTechnical } from './tech-context';

/**
 * Phase 2, B3: the backend pack for a project — the chosen stack's files and tests, contract
 * document, OpenAPI, agent skills and paste-ready backend phases (with the optional deploy phase). Built from the cached Backend Contract,
 * so it costs no AI call unless the contract itself is stale.
 */
export function generateBackendPack(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(PlanBackendInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'backend',
      action: 'generate_backend_pack',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    async () => {
      const contract = await ensureBackendContract(ctx, input.projectId, input.toolId);
      const project = requireProject(ctx, input.projectId);
      const toolId = input.toolId ?? project.targetTool;
      const tool = ctx.content.toolProfiles.find((t) => t.id === toolId);
      if (!tool) throw new DomainError('NOT_FOUND', `Unknown tool "${toolId}"`);
      const pack = buildBackendPack({
        contract,
        content: ctx.content.backend,
        tool,
        projectName: project.input.name,
        revision: contract.revision,
        language: project.language,
        technical: isTechnical(ctx, project),
        previous: ctx.repos.backendContracts.before(project.id, contract.revision),
        specRules: ctx.repos.buildSpecs.get(project.id)?.rules ?? [],
      });
      return {
        target: contract.target,
        revision: contract.revision,
        reasons: contract.reasons,
        blockedCapabilities: contract.blocked,
        ...pack,
        ruleStatus: statusOf(ctx, project.id, pack.files),
      };
    },
  );
}

/**
 * The backend pack as one ZIP (README, numbered backend phases, files at their project paths).
 * Refused while a validation check fails, so a broken contract never reaches the coding tool.
 */
export async function downloadBackend(ctx: ServiceContext, raw: unknown): Promise<DownloadFile> {
  const input = parseInput(PlanBackendInputSchema, raw);
  const pack = await generateBackendPack(ctx, input);
  if (pack.blocked.length)
    throw new DomainError(
      'INVALID_STATE',
      `Fix these backend checks first: ${pack.blocked.map((b) => b.message).join(' ')}`,
    );
  if (!pack.phases.length)
    throw new DomainError(
      'INVALID_STATE',
      pack.target === 'none'
        ? 'This app does not need a backend.'
        : `${pack.stack.label}: the AI coding tool builds this backend itself, so there is nothing to download.`,
    );
  const project = requireProject(ctx, input.projectId);
  const toolId = input.toolId ?? project.targetTool;
  const toolName =
    ctx.content.toolProfiles.find((t) => t.id === toolId)?.name ?? 'your AI coding tool';
  return {
    filename: `${backendFolderName(project.input.name)}.zip`,
    contentType: 'application/zip',
    bytes: zipFiles(backendBundle(pack, project.input.name, toolName), new Date(ctx.now())),
  };
}

/**
 * The last Backend Contract and its pack, with no AI call (for opening the Backend screen).
 * Null until the backend has been planned once.
 */
export function latestBackendPack(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(PlanBackendInputSchema, raw);
  const project = requireProject(ctx, input.projectId);
  const contract = ctx.repos.backendContracts.latest(project.id);
  const tool = ctx.content.toolProfiles.find((t) => t.id === (input.toolId ?? project.targetTool));
  if (!contract || !tool) return { contract: null, pack: null };
  const pack = buildBackendPack({
    contract,
    content: ctx.content.backend,
    tool,
    projectName: project.input.name,
    revision: contract.revision,
    language: project.language,
    technical: isTechnical(ctx, project),
    previous: ctx.repos.backendContracts.before(project.id, contract.revision),
    specRules: ctx.repos.buildSpecs.get(project.id)?.rules ?? [],
  });
  return { contract, pack: { ...pack, ruleStatus: statusOf(ctx, project.id, pack.files) } };
}

/**
 * V1: each critical rule's plain status (enforced, requires implementation, implemented but not
 * verified, reported, blocked), from the pack's manifest and the latest Build Check's evidence.
 */
function statusOf(
  ctx: ServiceContext,
  projectId: string,
  files: { path: string; content: string }[],
) {
  const m = packManifest(files);
  if (!m) return [];
  const last = ctx.repos.backendChecks.list(projectId).find((c) => c.evidence);
  return ruleStatuses(m, last?.evidence);
}
