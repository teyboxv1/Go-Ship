import type { BackendContractContent, Grant, GrantFinding } from '@go-ship/schemas';
import { grantContext } from './context';
import { grantReport } from './report';
import { grantId, grantSemantics, type GrantMeaning } from './semantics';

/* Test helpers (C2-B): build grants and confirm them the way C2-E will (tests only). */

export function grant(
  m: Partial<GrantMeaning> & Pick<GrantMeaning, 'entity' | 'action'>,
  extra: Partial<Grant> = {},
): Grant {
  const meaning: GrantMeaning = {
    principal: { kind: 'signed-in' },
    scope: { kind: 'all' },
    where: [],
    fields: { kind: 'all-allowed' },
    preconditions: [],
    ...m,
  };
  return {
    id: grantId(meaning),
    ...meaning,
    markedCritical: false,
    source: { kind: 'decision', ref: 'test' },
    status: 'proposed',
    unresolvedReasons: [],
    confirmation: null,
    ...extra,
  };
}

/** A person's confirmation, bound to the grant's meaning and context in `c`. */
export const confirmed = (c: BackendContractContent, g: Grant, by = 'editor-1'): Grant => ({
  ...g,
  status: 'confirmed',
  confirmation: {
    revision: 1,
    semantics: grantSemantics(g),
    context: grantContext(c, g),
    by,
    at: '2026-12-06T00:00:00Z',
    choice: 'yes',
  },
});

/** The contract with these grants confirmed (by id) and the rest as they are. */
export const confirming = (c: BackendContractContent, ids: string[]): BackendContractContent => ({
  ...c,
  grants: c.grants.map((g) => (ids.includes(g.id) ? confirmed(c, g) : g)),
});

/** The ids of grants matching a predicate. */
export const idsOf = (c: BackendContractContent, pick: (g: Grant) => boolean) =>
  c.grants.filter(pick).map((g) => g.id);

/** The report findings that name grant `g`, once it is added to `c`. */
export const findingsFor = (c: BackendContractContent, g: Grant): GrantFinding[] =>
  grantReport({ ...c, grants: [...c.grants, g] }).findings.filter((f) => f.grants.includes(g.id));

/** How the report assesses grant `g`, once it is added to `c`. */
export const assessed = (c: BackendContractContent, g: Grant) =>
  grantReport({ ...c, grants: [...c.grants, g] }).grants.find((a) => a.id === g.id)!;
