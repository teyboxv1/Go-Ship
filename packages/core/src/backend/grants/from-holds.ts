import type { BackendContractContent, Grant, GrantFields, Principal } from '@go-ship/schemas';
import { ANON } from '../access/needs';
import { tenantEntity, tenantPath } from '../access/tenant-path';
import { containAccess } from '../policies';
import { visibilityRules } from '../rules/visibility';
import { fieldRef, readableFields } from './fields';
import { operationRequirements } from './requirements';
import { grantId } from './semantics';

/*
 * Access C0 held (C2 checkpoint B): each need containment could not scope becomes a grant
 * suggestion so a person can decide it in C2-E. A suggestion is always `unresolved` with the
 * hold sentence as its reason: containment suggests access, it never confirms it. Its scope is
 * the access the operation asked for (every row), which a person may confirm or narrow.
 */

type C = Pick<
  BackendContractContent,
  | 'entities'
  | 'roles'
  | 'operations'
  | 'stateMachines'
  | 'queryPatterns'
  | 'invariants'
  | 'compilerVersion'
>;

export function grantsFromHolds(c: C): Grant[] {
  const { heldNeeds } = containAccess(c, { visibility: visibilityRules(c as never) });
  const out = new Map<string, Grant>();
  for (const { need, sentence } of heldNeeds) {
    const e = c.entities.find((x) => x.name === need.entity);
    if (!e) continue;
    const isRole = c.roles.some((r) => r.name === need.role);
    const principal: Principal =
      need.role === ANON && !isRole ? { kind: 'anonymous' } : { kind: 'role', role: need.role };
    const path = tenantPath(c, e);
    const tenant = tenantEntity(c);
    const scope =
      path.kind === 'ambiguous' && tenant
        ? { kind: 'member' as const, path: [], tenant: tenant.name }
        : { kind: 'all' as const };
    const written = operationRequirements(c, need.op)
      .filter((r) => r.entity === e.name && r.action === need.action)
      .flatMap((r) => r.fields.map((f) => f.field));
    const fields: GrantFields = {
      kind: 'list',
      fields:
        need.action === 'read'
          ? readableFields(e).map((f) => fieldRef(e, f))
          : e.fields.filter((f) => written.includes(f.name)).map((f) => fieldRef(e, f)),
    };
    const meaning = {
      principal,
      entity: e.name,
      action: need.action,
      scope,
      where: [],
      fields,
      preconditions: [],
    };
    const id = grantId(meaning);
    const prior = out.get(id);
    if (prior) {
      if (!prior.unresolvedReasons.includes(sentence)) prior.unresolvedReasons.push(sentence);
      continue;
    }
    out.set(id, {
      id,
      ...meaning,
      markedCritical: false,
      source: {
        kind: 'containment',
        ref: `${need.op.id}:${need.role}:${e.name}:${need.action}`,
        compilerVersion: c.compilerVersion,
      },
      status: 'unresolved',
      unresolvedReasons: [sentence],
      confirmation: null,
    });
  }
  return [...out.values()];
}
