import { isHostAiRequest } from '@go-ship/ai';
import {
  doneWhen,
  DomainError,
  pickArchitecture,
  runBuildCheck,
  type FindingDraft,
} from '@go-ship/core';
import { ScanError } from '@go-ship/ingest';
import {
  CheckBuildInputSchema,
  ProjectIdInputSchema,
  type BuildCheck,
  type ProjectSnapshot,
} from '@go-ship/schemas';
import { isAbsolute, relative, resolve } from 'node:path';
import type { ServiceContext } from './context';
import { currentDesign } from './design.service';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

const MAX_AI_CHARS = 60_000;
const BACKEND_FILE = /\.(sql|toml|ya?ml)$/i;
const MAX_FILE_CHARS = 8_000;

/** Optional allow-list: GO_SHIP_ALLOWED_ROOTS="/home/me/code:/work" limits which folders can be read. */
export function assertAllowedRoot(root: string) {
  const allowed = (process.env.GO_SHIP_ALLOWED_ROOTS ?? '')
    .split(':')
    .filter(Boolean)
    .map((r) => resolve(r));
  if (!allowed.length) return;
  const ok = allowed.some((a) => {
    const rel = relative(a, resolve(root));
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
  });
  if (!ok) throw new DomainError('VALIDATION', 'This folder is outside GO_SHIP_ALLOWED_ROOTS');
}

/** The files an AI reviewer should see first: routes/screens, then files that mention the phase's words. */
function pickFiles(s: ProjectSnapshot, keywords: string[]) {
  const words = keywords
    .flatMap((k) => k.toLowerCase().split(/[^\p{L}\p{N}]+/u))
    .filter((w) => w.length > 3);
  const scored = s.files
    .filter(
      (f) =>
        /\.(tsx?|jsx?|vue|svelte|astro|html?)$/.test(f.path) && !/\.test\.|\.spec\./.test(f.path),
    )
    .map((f) => {
      const text = `${f.path}\n${f.content}`.toLowerCase();
      const screen =
        /(^|\/)(app\/.*page|pages\/|screens?\/|views?\/|routes?\/)|(Page|Screen|View)\./.test(
          f.path,
        )
          ? 5
          : 0;
      return { f, score: screen + words.filter((w) => text.includes(w)).length };
    })
    .sort((a, b) => b.score - a.score);
  const out: { path: string; content: string }[] = [];
  let total = 0;
  for (const { f } of scored) {
    const content = f.content.slice(0, MAX_FILE_CHARS);
    if (total + content.length > MAX_AI_CHARS) break;
    out.push({ path: f.path, content });
    total += content.length;
  }
  return out;
}

/**
 * Build-check loop: read the user's project, check the current phase against the Blueprint,
 * its "Done when" list and the design system, then return one fix prompt (or the next phase).
 * Reads local files, so it only runs for the local MCP user — never for web requests.
 */
export function checkBuild(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(CheckBuildInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'iterate',
      action: 'check_build',
      projectId: input.projectId,
      input: raw,
      usesAi: ctx.ai.canInterview,
    },
    async () => {
      if (ctx.actorId !== null) {
        throw new DomainError(
          'UNAUTHORIZED',
          'Build checks read files on your computer — run them from the Go Ship MCP server (check_build).',
        );
      }
      const project = requireProject(ctx, input.projectId);
      const prompt = ctx.repos.prompts.latest(input.projectId);
      if (!prompt?.phases.length)
        throw new DomainError(
          'INVALID_STATE',
          'Generate the build prompt first (generate_prompt), then build Phase 1 and check it.',
        );
      const total = prompt.phases.length;
      const phase =
        input.phase ?? Math.min(total, ctx.repos.buildChecks.lastPassedPhase(input.projectId) + 1);
      if (phase > total) throw new DomainError('VALIDATION', `This plan has ${total} phases`);
      assertAllowedRoot(input.projectRoot);

      let snapshot: ProjectSnapshot;
      try {
        snapshot = await ctx.scanProject(input.projectRoot);
      } catch (e) {
        if (e instanceof ScanError) throw new DomainError('VALIDATION', e.message);
        throw e;
      }
      if (!snapshot.files.length)
        throw new DomainError(
          'VALIDATION',
          'No source files found in that folder — is it the right project?',
        );

      // The frontend check looks at the same files as before the backend phase existed.
      snapshot = { ...snapshot, files: snapshot.files.filter((f) => !BACKEND_FILE.test(f.path)) };
      const blueprint = requireBlueprint(ctx, input.projectId);
      const tool = ctx.content.toolProfiles.find((t) => t.id === project.targetTool);
      const tech = ctx.repos.tech.get(input.projectId);
      const base = {
        projectId: project.id,
        projectName: project.input.name,
        toolName: tool?.name ?? project.targetTool ?? 'your AI coding tool',
        snapshot,
        blueprint,
        tech,
        design: currentDesign(ctx, input.projectId),
        architecture: tool ? pickArchitecture(ctx.content.architectures, tool, tech) : null,
        phases: prompt.phases,
        spec: ctx.repos.buildSpecs.get(input.projectId),
        phase,
        now: ctx.now(),
        ids: ctx.ids,
        backendPlanned: !!ctx.repos.backendContracts.latest(input.projectId),
      };
      // Static pass first: the AI only judges what the scan could not prove.
      const draft = runBuildCheck(base);
      let ai: { checklist: BuildCheck['checklist']; findings: FindingDraft[] } | null = null;
      let aiNote = '';
      const unclear = draft.checklist.filter((c) => c.status === 'unclear').map((c) => c.item);
      if (
        ctx.ai.canInterview &&
        (unclear.length ||
          draft.findings.some((f) => f.category === 'feature' || f.category === 'journey'))
      ) {
        try {
          const out = await ctx.ai.reviewBuild({
            language: project.language,
            tool: base.toolName,
            phase,
            phaseTitle: draft.phaseTitle,
            checks: unclear,
            requirements: doneWhen(prompt.phases[phase - 1]!.markdown),
            staticFindings: draft.findings.map((f) => f.title),
            files: pickFiles(snapshot, [...unclear, draft.phaseTitle]),
          });
          ai = {
            checklist: out.checklist
              .filter((c) => unclear.includes(c.item))
              .map((c) => ({ ...c, source: 'ai' as const })),
            findings: out.findings.slice(0, 6).map((f) => ({
              category: f.category,
              severity: f.severity,
              title: f.title,
              detail: f.detail,
              evidence: f.path ? [{ path: f.path }] : [],
              fix: f.fix,
            })),
          };
        } catch (e) {
          if (isHostAiRequest(e)) throw e; // host mode: the assistant answers, then repeats the call
          aiNote = ' (AI review unavailable — static checks only)';
        }
      }
      const check = ai ? runBuildCheck({ ...base, ai, ids: ctx.ids }) : draft;
      const result = { ...check, summary: check.summary + aiNote };
      ctx.repos.buildChecks.insert(result);
      return {
        check: result,
        next: result.passed
          ? phase < total
            ? `Phase ${phase} passed. Paste the prompt in check.fixPrompt (Phase ${phase + 1}) into ${base.toolName}, then run check_build again.`
            : 'All phases pass. Try the app yourself; use follow_up for changes.'
          : `Paste check.fixPrompt into ${base.toolName}, then run check_build again for Phase ${phase}.`,
      };
    },
  );
}

export function listBuildChecks(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  requireProject(ctx, projectId);
  const checks = ctx.repos.buildChecks.list(projectId);
  return { checks, lastPassedPhase: ctx.repos.buildChecks.lastPassedPhase(projectId) };
}
