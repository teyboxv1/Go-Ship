import type { BackendContractContent, Grant, GrantStatus } from '@go-ship/schemas';
import { tenantEntity } from '../access/tenant-path';
import { fnv } from '../migrate/ledger';
import { confirmationHolds, effectiveStatus } from './semantics';

/*
 * The structure a grant relies on (C2 checkpoint B). The grant's semantics hash names tables and
 * fields; this context hash covers what those names mean in the contract: the fields, types,
 * links and flags of every table the grant touches, the tenant table, the role it names and the
 * state machines it may move. A confirmation records both. It holds, and carries forward to a
 * new revision, only while both are unchanged.
 */

type C = Pick<BackendContractContent, 'entities' | 'roles' | 'stateMachines'>;

function tablesOf(g: Grant): Set<string> {
  const names = new Set([g.entity]);
  const s = g.scope;
  if (s.kind === 'own' || s.kind === 'member') for (const h of s.path) names.add(h.entity);
  if (s.kind === 'member') names.add(s.tenant);
  for (const x of [...g.where, ...g.preconditions])
    if (x.kind !== 'unsupported') names.add(x.field.entity);
  if (g.fields.kind === 'list') for (const f of g.fields.fields) names.add(f.entity);
  return names;
}

export function grantContext(c: C, g: Grant): string {
  const lines: string[] = [];
  for (const name of [...tablesOf(g)].sort()) {
    const e = c.entities.find((x) => x.name === name);
    if (!e) {
      lines.push(`${name} missing`);
      continue;
    }
    lines.push(
      `${name} ${e.table} ${e.kind} owner:${e.owner.via}:${e.owner.path.map((p) => `${p.entity}.${p.field}`).join('>')}`,
    );
    for (const f of e.fields)
      lines.push(
        `  ${f.name} ${f.column} ${f.type} ${f.ref ?? ''} ${(f.enumValues ?? []).join('|')} ${f.pii} ${f.staffOnly} ${f.serverOnly} ${!!f.derived}`,
      );
    for (const m of c.stateMachines.filter((x) => x.entity === name))
      lines.push(
        `  machine ${m.field} ${m.states.join('|')} ${m.transitions.map((t) => `${t.from}>${t.to}:${t.operation}`).join(',')}`,
      );
  }
  lines.push(`tenant ${tenantEntity(c)?.name ?? '-'}`);
  if (g.principal.kind === 'role') {
    const role = g.principal.role;
    lines.push(`role ${role} ${c.roles.some((r) => r.name === role)}`);
  }
  const text = lines.join('\n');
  return `${fnv(text, 0x811c9dc5)}${fnv(text, 0x9747b28c)}`;
}

/** The status a grant has in this contract: a confirmation holds only for unchanged meaning and context. */
export function statusIn(c: C, g: Grant): GrantStatus {
  const s = effectiveStatus(g);
  if (s !== 'confirmed') return s;
  return g.confirmation!.context === grantContext(c, g) ? 'confirmed' : 'proposed';
}

/** A confirmation Go Ship may trust: made by a named person, for an earlier or this revision. */
export const trustworthy = (g: Grant, revision: number) =>
  !!g.confirmation &&
  g.confirmation.by.trim().length > 0 &&
  g.confirmation.revision <= revision &&
  (g.confirmation.choice === 'yes' || g.confirmation.choice === 'narrowed');

/**
 * C2-E: a person answered "nobody" to exactly this meaning (the id is the meaning). A denial
 * only closes access, so it is honored whatever changed around it; it is never a confirmation.
 */
export const denied = (g: Grant) =>
  g.confirmation?.choice === 'denied' &&
  g.confirmation.by.trim().length > 0 &&
  confirmationHolds(g);

/**
 * Carries the previous revision's decisions forward (correction 1, C2-E): a confirmation holds
 * on the grant with the same id (same semantics) only while it is trustworthy, still holds and
 * the context is unchanged; a person's own decision grant is kept as they made it (a recompile
 * proposes the same meaning again, possibly as an unresolved suggestion). A denial is always
 * kept. A confirmed decision whose context changed is unresolved: it needs a new confirmation.
 * Nothing is ever confirmed here that a person did not confirm.
 */
export function carryForward(c: C, previous: Grant[], revision: number, next: Grant[]): Grant[] {
  const out = next.map((g) => {
    const p = previous.find((x) => x.id === g.id && (x.status === 'confirmed' || denied(x)));
    if (!p) return g;
    if (denied(p))
      return p.source.kind === 'decision'
        ? p
        : {
            ...g,
            status: 'proposed' as const,
            unresolvedReasons: [],
            confirmation: p.confirmation,
          };
    if (!trustworthy(p, revision)) return g;
    const moved: Grant =
      p.source.kind === 'decision'
        ? p
        : { ...g, status: 'confirmed', confirmation: p.confirmation };
    return statusIn(c, moved) === 'confirmed' ? moved : g;
  });
  const ids = new Set(out.map((g) => g.id));
  for (const p of previous.filter((x) => x.source.kind === 'decision' && !ids.has(x.id))) {
    if (denied(p) || (statusIn(c, p) === 'confirmed' && trustworthy(p, revision))) out.push(p);
    else
      out.push({
        ...p,
        status: 'unresolved',
        unresolvedReasons: [
          ...p.unresolvedReasons,
          'The tables this decision relies on changed; it needs a new confirmation.',
        ],
      });
  }
  return out;
}
