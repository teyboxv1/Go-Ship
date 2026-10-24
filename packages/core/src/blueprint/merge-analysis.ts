import {
  BLUEPRINT_SECTIONS,
  type Blueprint,
  type BlueprintItem,
  type Extraction,
} from '@go-ship/schemas';
import type { IdGenerator } from '../shared/deps';
import { normalizeText } from './apply-patch';
import { blueprintFromExtraction } from './from-extraction';

/** Items the user has already settled — they survive re-analysis (BR-12). */
const isSettled = (i: BlueprintItem) =>
  !!i.answerId || !!i.tag || (i.source === 'inferred' && i.status !== 'unconfirmed');

/**
 * New analysis → new Blueprint version. Fresh extraction replaces unsettled items;
 * settled items (confirmed/rejected guesses, Grill Up answers, conflicts) are kept and never silently overwritten.
 */
export function mergeAnalysis(
  prev: Blueprint | null,
  projectId: string,
  extraction: Extraction,
  ids: IdGenerator,
): Blueprint {
  const fresh = blueprintFromExtraction(projectId, extraction, ids);
  if (!prev) return fresh;
  // Modules and journeys are kept; they are reconciled with the new features on the next Grill Up step.
  const next: Blueprint = {
    ...fresh,
    version: prev.version + 1,
    modules: prev.modules,
    journeys: prev.journeys,
    structureBasis: prev.structureBasis,
  };
  for (const section of BLUEPRINT_SECTIONS) {
    for (const old of prev[section].filter(isSettled)) {
      const key = normalizeText(old.text);
      const twin = next[section].findIndex((i) => normalizeText(i.text) === key);
      if (twin >= 0) next[section][twin] = old;
      else next[section] = [...next[section], old];
    }
  }
  return next;
}

/** Texts of settled items, given to the AI so it can flag contradictions instead of overwriting. */
export const settledTexts = (bp: Blueprint | null) =>
  bp
    ? BLUEPRINT_SECTIONS.flatMap((s) =>
        bp[s].filter((i) => isSettled(i) && i.status !== 'rejected').map((i) => i.text),
      )
    : [];
