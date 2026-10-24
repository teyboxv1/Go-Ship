import { BLUEPRINT_SECTIONS, type Blueprint, type Extraction } from '@go-ship/schemas';
import type { IdGenerator } from '../shared/deps';

/** Builds Blueprint v1 from AI extraction. User-stated items start confirmed; inferred start unconfirmed. */
export function blueprintFromExtraction(
  projectId: string,
  extraction: Extraction,
  ids: IdGenerator,
): Blueprint {
  const sections = Object.fromEntries(
    BLUEPRINT_SECTIONS.map((section) => [
      section,
      extraction[section].map((item) => ({
        id: ids.next('item'),
        text: item.text,
        source: item.source,
        status: item.source === 'user' ? ('confirmed' as const) : ('unconfirmed' as const),
        ...(item.priority ? { priority: item.priority } : {}),
      })),
    ]),
  ) as Pick<Blueprint, (typeof BLUEPRINT_SECTIONS)[number]>;

  return {
    projectId,
    version: 1,
    summary: extraction.summary,
    ...sections,
    modules: [],
    journeys: [],
    structureBasis: '',
  };
}
