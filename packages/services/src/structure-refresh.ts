import { createFakeAiClient, isHostAiRequest } from '@go-ship/ai';
import { mergeStructure } from '@go-ship/core';
import { StructureProposalSchema, type Blueprint, type Project } from '@go-ship/schemas';
import type { ServiceContext } from './context';

/**
 * Regenerates the AI-proposed modules and journeys (FR-07/08) and saves a new Blueprint version.
 * Confirmed modules/journeys are preserved. If the AI call fails, a deterministic proposal is used
 * so discovery is never blocked (FR "retry mechanisms"; the user can still edit everything).
 */
export async function refreshStructure(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  notes = '',
): Promise<{ blueprint: Blueprint; changedIds: string[] }> {
  const input = { language: project.language, blueprint: bp, notes };
  let proposal;
  try {
    proposal = StructureProposalSchema.parse(await ctx.ai.proposeStructure(input));
  } catch (e) {
    if (isHostAiRequest(e)) throw e;
    proposal = await createFakeAiClient().proposeStructure(input);
  }
  const merged = mergeStructure(bp, proposal, ctx.ids);
  ctx.repos.blueprints.save(merged.blueprint, ctx.now());
  return merged;
}
