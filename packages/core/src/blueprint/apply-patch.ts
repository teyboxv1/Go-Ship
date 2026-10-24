import {
  BLUEPRINT_SECTIONS,
  type Blueprint,
  type BlueprintDiff,
  type BlueprintItem,
  type BlueprintPatch,
} from '@go-ship/schemas';
import type { IdGenerator } from '../shared/deps';
import { DomainError } from '../shared/result';

export interface PatchResult {
  blueprint: Blueprint;
  diff: BlueprintDiff;
}

/** Normalized text used to detect duplicates ("Home page." == "home page"). */
export const normalizeText = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s]+/g, ' ')
    .replace(/[.!?؟,;:]+$/u, '')
    .trim();

const findSection = (bp: Blueprint, itemId: string) =>
  BLUEPRINT_SECTIONS.find((s) => bp[s].some((i) => i.id === itemId));

/** Applies a patch immutably and returns the new version plus a traceable diff. `answerId` tags created items only (updates keep their creator). */
export function applyPatch(
  bp: Blueprint,
  patch: BlueprintPatch,
  ids: IdGenerator,
  answerId?: string,
): PatchResult {
  const next: Blueprint = structuredClone(bp);
  const diff: BlueprintDiff = { added: [], updated: [], removed: [] };

  for (const itemId of [...patch.remove, ...patch.update.map((u) => u.itemId)]) {
    if (!findSection(bp, itemId)) throw new DomainError('NOT_FOUND', `Unknown item ${itemId}`);
  }

  for (const itemId of patch.remove) {
    const section = findSection(next, itemId)!;
    next[section] = next[section].filter((i) => i.id !== itemId);
    diff.removed.push(itemId);
  }

  for (const u of patch.update) {
    const section = findSection(next, u.itemId);
    if (!section) continue; // removed in same patch
    next[section] = next[section].map((i) =>
      i.id === u.itemId
        ? {
            ...i,
            ...(u.text !== undefined ? { text: u.text } : {}),
            ...(u.status ? { status: u.status } : {}),
            ...(u.priority ? { priority: u.priority } : {}),
          }
        : i,
    );
    diff.updated.push(u.itemId);
  }

  for (const { section, item } of patch.add) {
    const key = normalizeText(item.text);
    if (next[section].some((i) => normalizeText(i.text) === key)) continue; // duplicate → skip
    const created: BlueprintItem = {
      id: ids.next('item'),
      text: item.text,
      source: item.source,
      status: item.source === 'user' ? 'confirmed' : 'unconfirmed',
      ...(item.priority ? { priority: item.priority } : {}),
      ...(item.tag ? { tag: item.tag } : {}),
      ...(item.topic ? { topic: item.topic } : {}),
      ...(answerId ? { answerId } : {}),
    };
    next[section] = [...next[section], created];
    diff.added.push(created.id);
  }

  if (patch.summary !== undefined) next.summary = patch.summary;
  next.version = bp.version + 1;
  return { blueprint: next, diff };
}
