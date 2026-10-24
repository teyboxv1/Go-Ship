import type { BlueprintSection, ItemStatus, StructureOp } from '@go-ship/schemas';
import type { BlueprintEdit } from '@/lib/api-client/blueprint';

/** Builders for Live Blueprint edits (keeps components free of request shapes). */
export const edits = {
  itemStatus: (itemId: string, status: ItemStatus): BlueprintEdit => ({
    patch: { update: [{ itemId, status }] },
  }),
  itemText: (itemId: string, text: string): BlueprintEdit => ({
    patch: { update: [{ itemId, text, status: 'confirmed' }] },
  }),
  itemRemove: (itemId: string): BlueprintEdit => ({ patch: { remove: [itemId] } }),
  itemAdd: (section: BlueprintSection, text: string): BlueprintEdit => ({
    patch: { add: [{ section, item: { text, source: 'user' } }] },
  }),
  structure: (...ops: StructureOp[]): BlueprintEdit => ({ structure: ops }),
};

export type OnEdit = (edit: BlueprintEdit) => void;
