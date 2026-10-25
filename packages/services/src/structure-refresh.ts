import { mergeStructure } from '@go-ship/core';
import { StructureProposalSchema, type Blueprint, type Project } from '@go-ship/schemas';
import type { ServiceContext } from './context';

/**
 * Regenerates the AI-proposed modules and journeys (FR-07/08) and saves a new Blueprint version.
 * Confirmed modules/journeys are preserved. AI failures are reported (the user retries).
 */
export async function refreshStructure(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  notes = '',
): Promise<{ blueprint: Blueprint; changedIds: string[] }> {
  const input = { language: project.language, blueprint: bp, notes };
  // Always the real AI: a failure surfaces with a retry instead of a made-up structure.
  const proposal = StructureProposalSchema.parse(await ctx.ai.proposeStructure(input));
  const merged = mergeStructure(bp, proposal, ctx.ids);
  ctx.repos.blueprints.save(merged.blueprint, ctx.now());
  return merged;
}
