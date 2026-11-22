import type { ContractDraftAiOutput, ContractEntity, NestedInput } from '@go-ship/schemas';
import { childLink } from './derive';
import { camel, findName, list } from './names';

/* Create operations whose payload is more than one table: an order with its lines and address. */

export interface WriteGroup {
  key: string;
  fields: string[];
}

/**
 * Splits an AI `writes` line into plain fields and groups:
 * `items (productId, quantity), address (city, street), notes` →
 * fields [notes], groups [items: productId, quantity], [address: city, street].
 */
export function parseWrites(writes: string): { fields: string[]; groups: WriteGroup[] } {
  const fields: string[] = [];
  const groups: WriteGroup[] = [];
  const re = /([\w ]+?)\s*[([{]([^)\]}]*)[)\]}]|([^,;([{]+)/g;
  for (const m of writes.matchAll(re)) {
    if (m[1] !== undefined) {
      const inner = list(m[2] ?? '').map(camel);
      if (inner.length) groups.push({ key: camel(m[1]), fields: inner });
    } else fields.push(...list(m[3] ?? '').map(camel));
  }
  return { fields, groups };
}

type Resolved = Omit<NestedInput, 'input'>;

/**
 * What a group names: a table the main row points at (`address` → `orders.address_id`, written
 * first) or a child table (`items` → `OrderItem`, one row per list entry, linked to the new row).
 */
export function resolveGroup(
  key: string,
  main: ContractEntity,
  entities: ContractEntity[],
): Resolved | null {
  const toParent = main.fields.find(
    (f) => f.type === 'ref' && (f.name === key || camel(f.column) === `${key}Id`),
  );
  if (toParent?.ref) return { key, entity: toParent.ref, link: 'parent', column: toParent.column };
  const names = entities.map((e) => e.name).filter((n) => n !== main.name);
  const child = findName(names, `${main.name}${key}`) ?? findName(names, key);
  const e = child ? entities.find((x) => x.name === child) : undefined;
  const fk = e?.fields.find((f) => f.type === 'ref' && f.ref === main.name);
  return e && fk ? { key, entity: e.name, link: 'child', column: fk.column } : null;
}

/**
 * Before ownership is read: a child table named by a create's group gets its link to the main
 * table (`order_items.order_id`), so its rows are owned through the order. A text or JSON column
 * on the main table with the group's name (`orders.items`) is replaced by that child table.
 */
export function linkNestedChildren(
  draft: ContractDraftAiOutput['operations'],
  entities: ContractEntity[],
): void {
  const names = entities.map((e) => e.name);
  for (const d of draft.filter((x) => x.kind === 'command')) {
    const mainName = list(d.entities)
      .map((n) => findName(names, n))
      .find((n): n is string => !!n);
    const main = mainName && entities.find((e) => e.name === mainName);
    if (!main) continue;
    for (const g of parseWrites(d.writes).groups) {
      if (resolveGroup(g.key, main, entities)) continue;
      const others = names.filter((n) => n !== main.name);
      const childName = findName(others, `${main.name}${g.key}`) ?? findName(others, g.key);
      const child = childName && entities.find((e) => e.name === childName);
      if (!child) continue;
      child.fields.splice(1, 0, childLink(main.name));
      const i = main.fields.findIndex(
        (f) => f.name === g.key && (f.type === 'text' || f.type === 'jsonb'),
      );
      if (i >= 0) main.fields.splice(i, 1);
    }
  }
}

/** The groups of one create operation, resolved to tables; unknown groups become issues. */
export function nestedInputs(
  id: string,
  groups: WriteGroup[],
  main: ContractEntity,
  entities: ContractEntity[],
): { nested: NestedInput[]; issues: string[] } {
  const nested: NestedInput[] = [];
  const issues: string[] = [];
  for (const g of groups) {
    const r = resolveGroup(g.key, main, entities);
    if (r) nested.push({ ...r, input: g.fields });
    else
      issues.push(
        `${id} sends "${g.key}" (${g.fields.join(', ')}), which matches no linked table — review it.`,
      );
  }
  return { nested, issues };
}
