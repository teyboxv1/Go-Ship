import { acceptsStructure, applyPatch, applyStructureOps } from '@go-ship/core';
import type { StoredQuestion } from '@go-ship/db';
import type { Blueprint, BlueprintDiff, Project } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { patchForAnswer } from './grill-resolve';
import { refreshStructure } from './structure-refresh';

export interface Applied {
  blueprint: Blueprint;
  diff: BlueprintDiff;
}

/**
 * Turns one answer into the next Blueprint version (not yet saved for item patches).
 * Structure question: "yes" confirms all modules & journeys; anything else regenerates the
 * unconfirmed structure following the user's words (saved by refreshStructure).
 */
export async function applyAnswer(
  ctx: ServiceContext,
  project: Project,
  q: StoredQuestion,
  value: string,
  skip: boolean,
  current: Blueprint,
  answerId: string,
  remove: string[] = [],
): Promise<Applied> {
  if (q.kind === 'structure') {
    const copy = ctx.content.reviewCopy[project.language];
    if (skip) return { blueprint: current, diff: { added: [], updated: [], removed: [] } };
    if (acceptsStructure(value, copy)) {
      const r = applyStructureOps(current, [{ op: 'module.confirmAll' }], ctx.ids);
      return {
        blueprint: r.blueprint,
        diff: {
          added: [],
          updated: [...r.blueprint.modules, ...r.blueprint.journeys].map((x) => x.id),
          removed: [],
        },
      };
    }
    const r = await refreshStructure(ctx, project, { ...current, structureBasis: '' }, value);
    return { blueprint: r.blueprint, diff: { added: r.changedIds, updated: [], removed: [] } };
  }
  const patch = await patchForAnswer(ctx, q, value, skip, current);
  return applyPatch(current, { ...patch, remove: [...patch.remove, ...remove] }, ctx.ids, answerId);
}
