import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { hiddenColumns } from '../compile/grant-columns';

/*
 * The names a list may show for the rows it points at: the tool's owner, a booking's tool and
 * people. Which links is the contract's answer (the tables the operation lists), never the
 * caller's; one link deep; one display name per link, never the linked row. Whether a viewer gets
 * a name is decided by the server per row, by the linked table's own read rules.
 */

type C = BackendContractContent;

export interface RelatedName {
  /** The response key (`owner_name`). */
  key: string;
  /** The link on the listed row (`owner_id`). */
  column: string;
  entity: string;
  /** The display column of the linked row (`name`). */
  field: string;
}

const DISPLAY = ['display_name', 'full_name', 'name', 'title', 'label'];

/** The column people know a row by, when a list may show it; private ones only if a rule lists them. */
function displayColumn(c: C, e: ContractEntity): string | null {
  const hidden = hiddenColumns(c, e);
  const listed = (column: string) =>
    c.policies.some(
      (p) => p.entity === e.name && p.action === 'read' && p.fields?.includes(column),
    );
  return (
    DISPLAY.find((column) =>
      e.fields.some(
        (f) =>
          f.column === column &&
          f.type === 'text' &&
          !hidden.has(column) &&
          (!f.pii || listed(column)),
      ),
    ) ?? null
  );
}

export function relatedNames(c: C, op: Operation): RelatedName[] {
  const e = c.entities.find((x) => x.name === op.entities[0]);
  if (!e || op.kind !== 'query') return [];
  if (c.queryPatterns.some((p) => p.by === op.id && p.entity === e.name && p.aggregate)) return [];
  const hidden = hiddenColumns(c, e);
  return e.fields.flatMap((f) => {
    const target =
      f.type === 'ref' && !hidden.has(f.column) && op.entities.slice(1).includes(f.ref ?? '')
        ? c.entities.find((x) => x.name === f.ref)
        : undefined;
    const field = target && displayColumn(c, target);
    if (!target || !field) return [];
    const key = `${f.column.replace(/_id$/, '')}_${field}`;
    return e.fields.some((x) => x.column === key)
      ? []
      : [{ key, column: f.column, entity: target.name, field }];
  });
}
