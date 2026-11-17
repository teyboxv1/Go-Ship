import { AiError, promptHash } from '@go-ship/ai';
import {
  architectureText,
  laterFeatures,
  normalizeBuildSpec,
  pageText,
  pickArchitecture,
  projectTraits,
  requirementText,
  type BuildDecision,
} from '@go-ship/core';
import {
  BuildSpecAiOutputSchema,
  BuildSpecContentSchema,
  type Blueprint,
  type BuildSpec,
  type Project,
  type TechState,
  type ToolProfile,
} from '@go-ship/schemas';
import { createHash } from 'node:crypto';
import type { ServiceContext } from './context';

const confirmed = <T extends { status: string }>(xs: T[]) =>
  xs.filter((x) => x.status === 'confirmed');

/**
 * What the spec is generated from; a different basis means the spec is stale. The prompt template
 * hash replaces a hand-bumped version: editing build-spec.md regenerates specs automatically.
 */
const basisOf = (bp: Blueprint, decisions: BuildDecision[], toolId: string, arch: string | null) =>
  createHash('sha256')
    .update(
      JSON.stringify({ v: bp.version, decisions, toolId, arch, prompt: promptHash('build-spec') }),
    )
    .digest('hex')
    .slice(0, 16);

/**
 * Step B: data model, roles, screens and business rules for the prompt, written by the AI from the
 * confirmed Blueprint + build decisions. Cached until the Blueprint or decisions change.
 */
export async function ensureBuildSpec(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  decisions: BuildDecision[],
  tool: ToolProfile,
  tech: TechState | null,
): Promise<BuildSpec> {
  // The base folder structure is the AI's example; it tailors feature folders to this product.
  const arch = pickArchitecture(ctx.content.architectures, tool, tech);
  const basis = basisOf(bp, decisions, tool.id, arch?.id ?? null);
  const cached = ctx.repos.buildSpecs.get(project.id);
  if (cached?.basis === basis) return cached;

  const features = confirmed(bp.coreFeatures);
  const moduleOf = new Map(
    bp.modules.flatMap((m) => m.featureIds.map((id) => [id, m.name] as const)),
  );
  const raw = await ctx.ai.buildSpec({
    language: project.language,
    tool: tool.name,
    projectName: project.input.name,
    summary: bp.summary,
    users: confirmed(bp.targetUsers).map((i) => requirementText(i.text)),
    bilingual: projectTraits(bp).bilingual,
    features: features.map((f) => `${moduleOf.get(f.id) ?? 'Main'}: ${requirementText(f.text)}`),
    pages: confirmed(bp.pages).map((p) => pageText(p.text).replace(/\*\*/g, '')),
    journeys: bp.journeys
      .filter((j) => j.status !== 'rejected')
      .map((j) => `${j.role}: ${j.steps.map((s) => s.label).join(' → ')}`),
    flows: confirmed(bp.userFlows).map((i) => requirementText(i.text)),
    decisions: decisions.map((d) => `${d.question} → ${d.answer}`),
    constraints: confirmed(bp.constraints).map((i) => requirementText(i.text)),
    later: laterFeatures(tech).map((d) => d.choice),
    structure: arch ? architectureText(arch) : '',
  });
  // Fix small format slips (routes, rule ids, role names) instead of failing the whole step.
  const journeyRoles = bp.journeys.filter((j) => j.status !== 'rejected').map((j) => j.role);
  const shape = BuildSpecAiOutputSchema.safeParse(raw);
  const parsed = shape.success
    ? BuildSpecContentSchema.safeParse(
        normalizeBuildSpec(shape.data, journeyRoles, arch?.folders.map((f) => f.path) ?? []),
      )
    : shape;
  if (!parsed.success) {
    throw new AiError(
      `The AI returned an invalid build spec (${parsed.error.issues[0]?.message ?? 'schema'}) — try again`,
    );
  }
  const content = parsed.data;
  const spec: BuildSpec = { ...content, projectId: project.id, basis, createdAt: ctx.now() };
  ctx.repos.buildSpecs.save(spec);
  return spec;
}
