import { DomainError, emitterFor, runBackendCheck, TEST_MANIFEST_PATH } from '@go-ship/core';
import { ScanError } from '@go-ship/ingest';
import {
  CheckBackendInputSchema,
  ProjectIdInputSchema,
  TestManifestSchema,
  type ProjectSnapshot,
} from '@go-ship/schemas';
import { latestBackendPack } from './backend-pack.service';
import { validateSql } from './backend-sql-gate';
import { assertAllowedRoot } from './build-check.service';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';

/**
 * Phase 2, B5: check a backend phase in the user's project (read-only) plus the test output they
 * pasted. Static probes + imported test results (pgTAP/TAP, Vitest or Pest); a phase passes only when nothing failed and the
 * tests ran and passed. Reads local files, so it runs only for the local MCP user.
 */
export function checkBackend(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(CheckBackendInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'backend',
      action: 'check_backend',
      projectId: input.projectId,
      // The pasted test output can be long; the log keeps its size only.
      input: {
        ...input,
        testOutput: input.testOutput ? `(${input.testOutput.length} chars)` : undefined,
      },
      usesAi: false,
    },
    async () => {
      if (ctx.actorId !== null)
        throw new DomainError(
          'UNAUTHORIZED',
          'Backend checks read files on your computer — run them from the Go Ship MCP server (check_backend).',
        );
      const project = requireProject(ctx, input.projectId);
      const { contract, pack } = latestBackendPack(ctx, { projectId: project.id });
      if (!contract || !pack?.phases.length)
        throw new DomainError(
          'INVALID_STATE',
          'Plan the backend and get its phases first (backend_plan, generate_backend_prompt).',
        );
      const total = pack.phases.length;
      const phase =
        input.phase ?? Math.min(total, ctx.repos.backendChecks.lastPassedPhase(project.id) + 1);
      if (phase > total) throw new DomainError('VALIDATION', `The backend has ${total} phases`);
      assertAllowedRoot(input.projectRoot);
      let snapshot: ProjectSnapshot;
      try {
        snapshot = await ctx.scanProject(input.projectRoot);
      } catch (e) {
        if (e instanceof ScanError) throw new DomainError('VALIDATION', e.message);
        throw e;
      }
      const toolName =
        ctx.content.toolProfiles.find((t) => t.id === (input.toolId ?? project.targetTool))?.name ??
        'your AI coding tool';
      const emitter = emitterFor(contract.target);
      // C3-E: the manifest Go Ship computed for the stored revision (never the project's copy).
      const shippedManifest = pack.files.find((f) => f.path === TEST_MANIFEST_PATH);
      const manifest = shippedManifest
        ? TestManifestSchema.parse(JSON.parse(shippedManifest.content))
        : undefined;
      const gate = await validateSql(ctx, contract);
      const testCommand = pack.stack.testCommand;
      const check = runBackendCheck({
        id: ctx.ids.next('bck'),
        projectId: project.id,
        projectName: project.input.name,
        toolName,
        contract,
        revision: contract.revision,
        phases: pack.phases,
        shipped:
          contract.target === 'supabase'
            ? pack.files.filter((f) => /^supabase\/(migrations|tests)\//.test(f.path))
            : pack.files,
        testCount: emitter?.testCount(contract) ?? 0,
        snapshot,
        phase,
        testOutput: input.testOutput,
        now: ctx.now(),
        manifest,
        artifacts: gate.status,
      });
      ctx.repos.backendChecks.insert(check);
      return {
        check,
        next: check.passed
          ? phase < total
            ? `Backend phase ${phase} passed. Paste check.fixPrompt (backend phase ${phase + 1}) into ${toolName}, then run check_backend again.`
            : 'All backend phases pass. Try the app with two users and signed out.'
          : `Paste check.fixPrompt into ${toolName}, run "${testCommand}", then call check_backend again with its output.`,
        stack: pack.stack.label,
        testCommand,
      };
    },
  );
}

/** Backend check history for the web (read-only). */
export function listBackendChecks(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  requireProject(ctx, projectId);
  return {
    checks: ctx.repos.backendChecks.list(projectId),
    lastPassedPhase: ctx.repos.backendChecks.lastPassedPhase(projectId),
  };
}
