import type {
  BackendContractContent,
  ContractEntity,
  Grant,
  Operation,
  Policy,
} from '@go-ship/schemas';
import { ANON } from '../access/needs';
import { grantedRole, SIGNED_IN } from '../access/roles';
import { ruleCases } from './cases';

/*
 * C2-D: the access rules the security tests start from. A confirmed grant gives its principal,
 * scope, fields and the operations it activated; a C0/C1 policy no grant carries gives the same
 * by its role, condition and columns (as compiled). Never operation or role names.
 */

type C = BackendContractContent;
type Action = Policy['action'];

export const ACTION: Record<Operation['effect'], Action | null> = {
  read: 'read',
  create: 'create',
  update: 'update',
  transition: 'update',
  delete: 'delete',
} as Record<Operation['effect'], Action | null>;

/** Operations a grant decides: its entity and action, activated by confirmed grants. */
export const grantOperations = (c: C, g: Grant) =>
  c.operations.filter(
    (o) =>
      o.entities[0] === g.entity &&
      ACTION[o.effect] === g.action &&
      (c.grantActivated ?? []).includes(o.id),
  );

const columnsOf = (e: ContractEntity, g: Grant) =>
  g.fields.kind === 'all-allowed'
    ? null
    : g.fields.fields.map((f) => e.fields.find((x) => x.name === f.field)?.column ?? f.field);

/** One access rule: a confirmed grant, or a C0/C1 policy no grant carries (same semantics). */
export interface Rule {
  id: string;
  grant: string | null;
  meaning: string | null;
  entity: string;
  action: Action;
  principal: 'role' | 'signed-in' | 'anonymous';
  scope: 'all' | 'own' | 'member';
  /** Columns the rule gives (null: the default set). */
  cols: string[] | null;
  policy: Policy;
  ops: Operation[];
}

const SCOPE = { all: 'all', own: 'own', tenant: 'member' } as const;

/** The rule of a confirmed grant (none when no compiled policy carries it). */
function grantRule(c: C, g: Grant): Rule[] {
  const e = c.entities.find((x) => x.name === g.entity);
  const policy = c.policies.find((p) => p.grant === g.id);
  if (!e || !policy) return [];
  return [
    {
      id: g.id,
      grant: g.id,
      meaning: g.confirmation?.semantics ?? null,
      entity: g.entity,
      action: g.action,
      principal: g.principal.kind,
      scope: g.scope.kind === 'all' ? 'all' : g.scope.kind === 'own' ? 'own' : 'member',
      cols: columnsOf(e, g),
      policy,
      ops: grantOperations(c, g),
    },
  ];
}

/** The rule of a C0/C1 policy no grant carries: its role, condition and columns, as compiled. */
function policyRule(c: C, p: Policy): Rule[] {
  if (p.grant || p.condition === 'none') return [];
  const activated = new Set(c.grantActivated ?? []);
  const ops = c.operations.filter(
    (o) => o.entities[0] === p.entity && ACTION[o.effect] === p.action && !activated.has(o.id),
  );
  const principal =
    p.role === ANON
      ? 'anonymous'
      : p.role === SIGNED_IN || !grantedRole(c, p.role)
        ? 'signed-in'
        : 'role';
  return [
    {
      id: `P-${p.entity}.${p.action}.${p.role.replace(/[^A-Za-z0-9]+/g, '-')}.${p.condition}`,
      grant: null,
      meaning: null,
      entity: p.entity,
      action: p.action,
      principal,
      scope: SCOPE[p.condition],
      cols: p.fields ?? null,
      policy: p,
      ops: [
        ...ops.filter((o) => o.roles.includes(p.role)),
        ...ops.filter((o) => !o.roles.includes(p.role)),
      ],
    },
  ];
}

/**
 * T-SEC-2 cases of every confirmed grant the contract enforces (grant id order), then of every
 * policy no grant carries (C0/C1 containment rules are tested by the same semantics).
 */
export function securityGrantCases(c: C) {
  const grants = c.grants
    .filter((g) => g.status === 'confirmed')
    .sort((a, b) => a.id.localeCompare(b.id))
    .flatMap((g) => grantRule(c, g));
  const policies = c.policies.flatMap((p) => policyRule(c, p));
  const seen = new Set<string>();
  return [...grants, ...policies]
    .filter((r) => !seen.has(r.id) && !!seen.add(r.id))
    .flatMap((r) => ruleCases(c, r));
}
