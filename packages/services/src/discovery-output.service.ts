import { assessReadiness, computeTopics, DomainError } from '@go-ship/core';
import {
  ContinueInputSchema,
  ProjectIdInputSchema,
  type Blueprint,
  type BlueprintItem,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

const live = (xs: BlueprintItem[]) => xs.filter((x) => x.status !== 'rejected');
const view = (i: BlueprintItem) => ({
  text: i.text,
  status: i.status,
  source: i.source,
  ...(i.priority ? { priority: i.priority } : {}),
});

/** Module 02 output for Module 03 (spec §10): the structured Product Blueprint. */
export function buildProductBlueprint(ctx: ServiceContext, projectId: string) {
  const project = requireProject(ctx, projectId);
  const bp: Blueprint = requireBlueprint(ctx, projectId);
  const features = new Map(bp.coreFeatures.map((f) => [f.id, f.text]));
  const topics = computeTopics(bp);
  return {
    productOverview: {
      name: project.input.name,
      purpose: live(bp.goals).map(view),
      productType: project.input.projectType,
      description: bp.summary,
    },
    targetUsers: live(bp.targetUsers).map(view),
    coreFeatures: live(bp.coreFeatures).map(view),
    modules: bp.modules.map((m) => ({
      name: m.name,
      status: m.status,
      features: m.featureIds.map((id) => features.get(id)).filter(Boolean),
    })),
    userJourneys: bp.journeys.map((j) => ({
      role: j.role,
      status: j.status,
      edited: j.source === 'user' || j.steps.some((s) => s.source === 'user'),
      steps: j.steps.map((s) => s.label),
    })),
    uiDirection: live(bp.uiDirection).map(view),
    functionalContext: {
      pages: live(bp.pages).map(view),
      userFlows: live(bp.userFlows).map(view),
      constraints: live(bp.constraints).map(view),
      decisions: ctx.repos.answers
        .list(projectId)
        .filter((a) => !a.skipped)
        .map((a) => ({ question: a.questionText, answer: a.value })),
    },
    unresolved: {
      openQuestions: bp.openQuestions.filter((i) => i.status === 'unconfirmed').map((i) => i.text),
      unconfirmedAssumptions: [
        ...bp.assumptions,
        ...bp.goals,
        ...bp.targetUsers,
        ...bp.coreFeatures,
        ...bp.uiDirection,
        ...bp.pages,
        ...bp.userFlows,
      ]
        .filter((i) => i.status === 'unconfirmed')
        .map((i) => i.text),
      conflicts: bp.openQuestions
        .filter((i) => i.tag === 'conflict' && i.status === 'unconfirmed')
        .map((i) => i.text),
    },
    originalContext: {
      messages: ctx.repos.messages
        .list(projectId)
        .filter((m) => m.role === 'user')
        .map((m) => m.text),
      references: ctx.repos.references.list(projectId).map((r) => ({ url: r.url, title: r.title })),
      attachments: ctx.repos.attachments
        .list(projectId)
        .filter((a) => a.status === 'processed')
        .map((a) => a.name),
    },
    preferredLanguage: project.language,
    topics,
    readiness: assessReadiness(bp, topics),
  };
}

export function getProductBlueprint(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return buildProductBlueprint(ctx, projectId);
}

/** "Continue to Tech Stack" (FR-12): user-controlled, never automatic. */
export function continueToTechStack(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(ContinueInputSchema, raw);
  return logged(
    ctx,
    { stage: 'grill-up', action: 'continue_to_tech_stack', projectId: input.projectId, input: raw },
    () => {
      const project = requireProject(ctx, input.projectId);
      if (!['grilling', 'grilled', 'tech-stack'].includes(project.status))
        throw new DomainError('INVALID_STATE', 'Finish the core discovery in Grill Up first');
      const readiness = assessReadiness(requireBlueprint(ctx, input.projectId));
      if (!readiness.ready && !input.acknowledge) {
        throw new DomainError(
          'INVALID_STATE',
          `Critical gaps remain (${readiness.blockers.join(', ')}). Resolve them, or continue with acknowledge: true.`,
        );
      }
      ctx.repos.projects.setStatus(input.projectId, 'tech-stack', ctx.now());
      return {
        project: requireProject(ctx, input.projectId),
        productBlueprint: buildProductBlueprint(ctx, input.projectId),
      };
    },
  );
}
