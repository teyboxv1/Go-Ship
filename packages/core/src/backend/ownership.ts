import type { ContractEntity } from '@go-ship/schemas';
import { parseOwnership } from './draft-parse';
import { camel, findName, snake } from './names';

/** Sets each entity's owner from the draft; adds the owner column when the spec lacked one. */
export function applyOwnership(entities: ContractEntity[], lines: string[]): string[] {
  const { items, issues } = parseOwnership(lines, entities);
  for (const o of items) {
    const e = entities.find((x) => x.name === o.entity)!;
    if (o.via === 'relation') {
      const parent = entities.find(
        (x) =>
          x.name ===
          findName(
            entities.map((p) => p.name),
            o.target,
          ),
      );
      const fk = parent && e.fields.find((f) => f.type === 'ref' && f.ref === parent.name);
      if (!parent || !fk) {
        issues.push(`${e.name} is owned via "${o.target}", but it has no link to that table.`);
        continue;
      }
      e.owner = { via: 'relation', path: `${e.table}.${fk.column} → ${parent.table}` };
      continue;
    }
    // "id (auth user id)" → "id": notes in brackets are not part of the name.
    const target =
      o.target
        .replace(/\(.*?\)/g, ' ')
        .trim()
        .split(/\s+/)[0] ?? '';
    if (o.via === 'self') {
      // Profile pattern (Supabase): the row's own id is the signed-in user's id.
      if (snake(target) === 'id') {
        e.owner = { via: 'self', path: `${e.table}.id` };
        continue;
      }
      // "Order: customer" where customer_id links to Customer: owned through that customer.
      const fk = e.fields.find(
        (f) =>
          f.type === 'ref' &&
          (f.name === target || f.column === `${snake(target).replace(/_id$/, '')}_id`),
      );
      const parent = fk && entities.find((p) => p.name === fk.ref);
      if (fk && parent) {
        e.owner = { via: 'relation', path: `${e.table}.${fk.column} → ${parent.table}` };
        continue;
      }
    }
    const column =
      o.via === 'tenant' ? `${snake(target)}_id` : snake(target).replace(/_id$/, '') + '_id';
    if (!e.fields.some((f) => f.column === column))
      e.fields.push({
        name: camel(column),
        column,
        type: o.via === 'tenant' ? 'ref' : 'uuid',
        ...(o.via === 'tenant'
          ? {
              ref:
                findName(
                  entities.map((x) => x.name),
                  o.target,
                ) ?? o.target,
            }
          : {}),
        nullable: o.via === 'self',
        unique: false,
        pii: false,
        serverOnly: o.via !== 'tenant',
        notes:
          o.via === 'tenant'
            ? 'Tenant this row belongs to'
            : 'Signed-in user who owns the row (auth user id); empty for guest rows',
      });
    e.owner = { via: o.via, path: `${e.table}.${column}` };
  }
  return issues;
}
