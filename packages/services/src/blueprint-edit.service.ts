import {
  applyPatch,
  applyStructureOps,
  assessReadiness,
  computeTopics,
  DomainError,
  staleQuestionIds,
} from '@go-ship/core';
import { EditBlueprintInputSchema } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

const EDITABLE = ['confirmed', 'grilling', 'grilled', 'tech-stack'];

/**
 * Live Blueprint editing (FR-10). Edits are saved as confirmed requirements, synchronised with
 * the questioning context (questions they resolve are dropped), and never touch unrelated items (BR-13).
 */
export function editBlueprint(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(EditBlueprintInputSchema, raw);
  return logged(
    ctx,
    { stage: 'grill-up', action: 'edit_blueprint', projectId: input.projectId, input: raw },
    () => {
      const project = requireProject(ctx, input.projectId);
      if (!EDITABLE.includes(project.status))
        throw new DomainError(
          'INVALID_STATE',
          'The Blueprint can be edited once Grill Up has started',
        );
      const current = requireBlueprint(ctx, input.projectId);
      // User-added items are user-stated → confirmed by applyPatch.
      const patch = {
        ...input.patch,
        add: input.patch.add.map((a) => ({ ...a, item: { ...a.item, source: 'user' as const } })),
      };
      const items = applyPatch(current, patch, ctx.ids);
      const structure = input.structure.length
        ? applyStructureOps(items.blueprint, input.structure, ctx.ids)
        : { blueprint: items.blueprint, changedIds: [] };
      const blueprint = { ...structure.blueprint, version: current.version + 1 };
      const topics = computeTopics(blueprint);
      const stale = staleQuestionIds(
        ctx.repos.grillQuestions.open(input.projectId),
        blueprint,
        topics,
      );
      ctx.repos.transaction(() => {
        ctx.repos.blueprints.save(blueprint, ctx.now());
        stale.forEach((id) => ctx.repos.grillQuestions.discard(input.projectId, id));
      });
      return {
        blueprint,
        diff: { ...items.diff, updated: [...items.diff.updated, ...structure.changedIds] },
        topics,
        readiness: assessReadiness(blueprint, topics),
        discardedQuestionIds: stale,
      };
    },
  );
}
