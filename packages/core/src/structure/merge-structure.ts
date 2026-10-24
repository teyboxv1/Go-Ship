import type { Blueprint, Journey, Module, StructureProposal } from '@go-ship/schemas';
import { normalizeText } from '../blueprint/apply-patch';
import type { IdGenerator } from '../shared/deps';

const liveFeatures = (bp: Blueprint) => bp.coreFeatures.filter((f) => f.status !== 'rejected');

/** Fingerprint of the feature set; when it changes, the structure is regenerated. */
export const featureBasis = (bp: Blueprint): string =>
  liveFeatures(bp)
    .map((f) => `${f.id}:${normalizeText(f.text)}`)
    .sort()
    .join('|');

/** True when there are features and the structure was built from a different feature set. */
export const needsStructure = (bp: Blueprint): boolean =>
  liveFeatures(bp).length > 0 && featureBasis(bp) !== bp.structureBasis;

export interface StructureMerge {
  blueprint: Blueprint;
  /** New module / journey / step ids (for "recent change" highlights). */
  changedIds: string[];
}

/**
 * Applies an AI structure proposal (FR-07/08). Confirmed modules and journeys are preserved;
 * only unconfirmed ones are replaced. Features stay in at most one module; unknown ids are dropped.
 */
export function mergeStructure(
  bp: Blueprint,
  proposal: StructureProposal,
  ids: IdGenerator,
): StructureMerge {
  const valid = new Set(liveFeatures(bp).map((f) => f.id));
  const changedIds: string[] = [];
  const kept: Module[] = bp.modules
    .filter((m) => m.status === 'confirmed')
    .map((m) => ({ ...m, featureIds: m.featureIds.filter((id) => valid.has(id)) }));
  const taken = new Set(kept.flatMap((m) => m.featureIds));
  const proposed: Module[] = [];

  for (const p of proposal.modules) {
    const fresh = p.featureIds.filter((id) => valid.has(id) && !taken.has(id));
    fresh.forEach((id) => taken.add(id));
    const twin = kept.find((m) => normalizeText(m.name) === normalizeText(p.name));
    if (twin) {
      twin.featureIds = [...twin.featureIds, ...fresh]; // additive only; the user's module is not renamed
      continue;
    }
    if (!fresh.length) continue;
    const id = ids.next('mod');
    changedIds.push(id);
    proposed.push({
      id,
      name: p.name,
      source: 'inferred',
      status: 'unconfirmed',
      featureIds: fresh,
    });
  }

  const keptJourneys: Journey[] = bp.journeys.filter((j) => j.status === 'confirmed');
  const roles = new Set(keptJourneys.map((j) => normalizeText(j.role)));
  const newJourneys: Journey[] = proposal.journeys
    .filter((j) => !roles.has(normalizeText(j.role)) && j.steps.length > 0)
    .map((j) => {
      const id = ids.next('jrn');
      changedIds.push(id);
      return {
        id,
        role: j.role,
        source: 'inferred',
        status: 'unconfirmed',
        steps: j.steps.map((label) => {
          const sid = ids.next('step');
          changedIds.push(sid);
          return { id: sid, label, source: 'inferred' as const, status: 'unconfirmed' as const };
        }),
      };
    });

  return {
    blueprint: {
      ...bp,
      version: bp.version + 1,
      modules: [...kept, ...proposed],
      journeys: [...keptJourneys, ...newJourneys],
      structureBasis: featureBasis(bp),
    },
    changedIds,
  };
}
