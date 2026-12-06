import type { ContractEntity, ContractField } from '@go-ship/schemas';
import { parseOwnership } from './draft-parse';
import { camel, findName, snake } from './names';
import { isMiss, ownerPath, ownsItself, resolveColumn, unresolvedIssue } from './resolve';

/**
 * Sets each entity's owner from the draft; adds the owner column only when the spec lacked one
 * (an existing `approver uuid` field is reused, never duplicated as `approver_id`). The owner
 * alias must be a column, a role or a table: anything else is an unresolved reference.
 */
export function applyOwnership(
  entities: ContractEntity[],
  lines: string[],
  roles: string[],
): string[] {
  const { items, issues } = parseOwnership(lines, entities);
  const known = (name: string) =>
    !!findName(roles, name) ||
    !!findName(
      entities.map((x) => x.name),
      name,
    );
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
        issues.push(
          unresolvedIssue(
            `${e.name} is owned via "${o.target}", but it has no link to that table`,
            null,
          ),
        );
        continue;
      }
      e.owner = { via: 'relation', path: ownerPath(e, fk.column, parent) };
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
        e.owner = { via: 'self', path: ownerPath(e, 'id') };
        continue;
      }
      // "Order: customer" where customer_id links to Customer: owned through that customer.
      const fk = e.fields.find(
        (f) =>
          f.type === 'ref' &&
          (f.name === target || f.column === `${snake(target).replace(/_id$/, '')}_id`),
      );
      const parent = fk && entities.find((p) => p.name === fk.ref);
      // The parent is the user's own account row (customers.id = user id): the link IS the owner,
      // filled by the server — never an id the browser must send.
      if (fk && parent && isAccountTable(parent)) {
        fk.serverOnly = true;
        fk.nullable = true;
        fk.onDelete = 'cascade';
        e.owner = { via: 'self', path: ownerPath(e, fk.column) };
        continue;
      }
      if (fk && parent) {
        e.owner = { via: 'relation', path: ownerPath(e, fk.column, parent) };
        continue;
      }
      // The spec already has the owner as a user id (`approver uuid`): that field is the owner.
      const hit = resolveColumn(e, target);
      if (!isMiss(hit) && hit.field?.type === 'uuid') {
        Object.assign(hit.field, { serverOnly: true, nullable: true });
        e.owner = { via: 'self', path: ownerPath(e, hit.column) };
        continue;
      }
      if (isMiss(hit) && !known(target)) {
        issues.push(unresolvedIssue(`ownership "${e.name}: ${o.target}"`, hit, e.name));
        continue;
      }
    }
    if (
      o.via === 'tenant' &&
      !findName(
        entities.map((x) => x.name),
        o.target,
      )
    ) {
      issues.push(
        unresolvedIssue(`ownership "${e.name}: tenant ${o.target}" names no table`, null),
      );
      continue;
    }
    const column =
      o.via === 'tenant' ? `${snake(target)}_id` : snake(target).replace(/_id$/, '') + '_id';
    const field: ContractField = {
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
      staffOnly: false,
      notes:
        o.via === 'tenant'
          ? 'Tenant this row belongs to'
          : 'Signed-in user who owns the row (auth user id); empty for guest rows',
    };
    // A spec field with the same name (`customerId: string`) becomes the real owner column: a
    // text owner breaks every "own rows" comparison with the user's uuid (S5 gap 28).
    const i = e.fields.findIndex((f) => f.column === column);
    if (i < 0) e.fields.push(field);
    else if (o.via === 'self' || e.fields[i]!.type !== 'ref')
      e.fields[i] = { ...field, name: e.fields[i]!.name };
    e.owner = { via: o.via, path: ownerPath(e, column) };
  }
  return issues;
}

/** Sign-up, sign-in and code checks: the auth provider's job, not a table operation. */
export const AUTH_OP = /^(sign|log|register|reset|verify|otp|password|confirmEmail)/i;
const MY_ACCOUNT = /^(get|update|edit|view)My(Profile|Account|Details)$/i;

/** The table whose row is the user's own account (`customers.id` = the auth user's id). */
export const isAccountTable = (e: ContractEntity) => e.owner.via === 'self' && ownsItself(e);

/**
 * A table people sign up into (`registerWithEmail` → Customer) or read as "my profile" holds one
 * row per user: when the draft gave it no owner, the row's id is the signed-in user's id. Without
 * this, "get my profile" lists every customer to every user.
 */
export function ownAccountTables(
  entities: ContractEntity[],
  operations: { name: string; entities: string }[],
) {
  const names = entities.map((e) => e.name);
  for (const d of operations) {
    const id = camel(d.name);
    if (!AUTH_OP.test(id) && !MY_ACCOUNT.test(id)) continue;
    const main = findName(names, d.entities.split(/[,;]/)[0]?.trim() ?? '');
    const e = main && entities.find((x) => x.name === main);
    if (!e || e.kind !== 'core' || e.owner.via !== 'none') continue;
    e.owner = { via: 'self', path: ownerPath(e, 'id') };
  }
}

/** An account row is created at sign-up with only the email and name: the rest comes later. */
export function relaxAccountTables(entities: ContractEntity[]) {
  for (const e of entities.filter(isAccountTable))
    for (const f of e.fields) if (f.column !== 'id' && !f.derived) f.nullable = true;
}
