import { applyPatch, DomainError, followUpContext } from '@go-ship/core';
import { FollowUpInputSchema, ProjectIdInputSchema, type FollowUp } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

/** Follow-ups start once the stack is confirmed (a tool is selected) — i.e. after the first prompt. */
const ITERATE = ['tool-selected', 'prompt-ready'];

/**
 * Iteration loop: the user's words (verbatim) → one targeted follow-up prompt built from the
 * Product + Technical Blueprint. A new feature is added to the Blueprint so later prompts include it.
 */
export function createFollowUp(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(FollowUpInputSchema, raw);
  return logged(
    ctx,
    { stage: 'iterate', action: 'follow_up', projectId: input.projectId, input: raw, usesAi: true },
    async () => {
      const project = requireProject(ctx, input.projectId);
      if (!ITERATE.includes(project.status) || !project.targetTool)
        throw new DomainError(
          'INVALID_STATE',
          'Confirm your Tech Stack and build the first version first',
        );
      const bp = requireBlueprint(ctx, input.projectId);
      const tech = ctx.repos.tech.get(input.projectId);
      const tool = ctx.content.toolProfiles.find((t) => t.id === project.targetTool);
      const history = ctx.repos.followUps.list(input.projectId);
      const out = await ctx.ai.followUp({
        language: project.language,
        tool: tool?.name ?? project.targetTool,
        feedback: input.feedback,
        kind: input.kind,
        context: followUpContext(bp, tech, input.feedback),
        history: history.map((h) => `${h.kind}: ${h.title}`),
      });
      let featureItemId: string | null = null;
      const at = ctx.now();
      const followUp: FollowUp = {
        id: ctx.ids.next('fu'),
        projectId: input.projectId,
        feedback: input.feedback,
        kind: out.kind,
        title: out.title,
        prompt: out.prompt,
        featureItemId,
        createdAt: at,
      };
      ctx.repos.transaction(() => {
        if (out.kind === 'feature' && out.addsFeature && input.addToBlueprint) {
          const { blueprint, diff } = applyPatch(
            bp,
            {
              add: [
                {
                  section: 'coreFeatures',
                  item: { text: out.addsFeature, source: 'user', priority: 'should' },
                },
              ],
              update: [],
              remove: [],
            },
            ctx.ids,
          );
          if (diff.added.length) {
            ctx.repos.blueprints.save(blueprint, at);
            featureItemId = diff.added[0]!;
          }
        }
        ctx.repos.followUps.insert({ ...followUp, featureItemId });
      });
      return { followUp: { ...followUp, featureItemId }, count: history.length + 1 };
    },
  );
}

export function listFollowUps(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  requireProject(ctx, projectId);
  return { followUps: ctx.repos.followUps.list(projectId) };
}
