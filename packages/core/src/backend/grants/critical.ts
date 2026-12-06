import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { tenantPath } from '../access/tenant-path';
import { allowedFields } from './fields';
import { crossOwner } from './paths';

/*
 * What makes a grant critical (fix plan §1.4), from structure only — never from a role's name or
 * level, and never from a missing flag: a table without a personal-data flag is not proof that
 * its fields are public, so giving every row of any table to everyone is always critical.
 * Criticality decides what is flagged first. It never lets a grant skip confirmation.
 */

type C = Pick<BackendContractContent, 'entities' | 'roles' | 'stateMachines'>;

export function criticalBecause(c: C, g: Grant): string[] {
  const e = c.entities.find((x) => x.name === g.entity);
  const out: string[] = [];
  if (g.markedCritical) out.push('The draft or a person marked it critical.');
  if (!e) return out;
  if (e.owner.via === 'self' || e.owner.via === 'relation')
    out.push(`${e.name} rows belong to users.`);
  const path = tenantPath(c, e);
  if (path.kind === 'self' || path.kind === 'path' || e.owner.via === 'tenant')
    out.push(`${e.name} rows belong to a tenant.`);
  // Only flagged fields this grant reaches: a read that leaves out cost price does not expose it.
  const table = e;
  const reached = allowedFields(c, g);
  const flagged = (pick: (f: (typeof table.fields)[number]) => boolean, what: string) => {
    const names = table.fields
      .filter((f) => pick(f) && (g.action === 'delete' || reached.has(`${table.name}.${f.name}`)))
      .map((f) => f.name);
    if (names.length) out.push(`It reaches ${what} of ${table.name} (${names.join(', ')}).`);
  };
  flagged((f) => f.pii, 'personal data');
  flagged((f) => f.staffOnly, 'staff-only fields');
  flagged((f) => f.type === 'money', 'money fields');
  const broad = g.principal.kind === 'anonymous' || g.principal.kind === 'signed-in';
  if (broad && g.scope.kind === 'all')
    out.push(
      `${g.principal.kind === 'anonymous' ? 'Anyone' : 'Every signed-in user'} gets every ${e.name} row; Go Ship cannot know which of its fields are private.`,
    );
  if (broad && g.action !== 'read')
    out.push(
      `${g.principal.kind === 'anonymous' ? 'Anyone' : 'Every signed-in user'} may ${g.action} ${e.name} rows.`,
    );
  if (crossOwner(c, g))
    out.push(`It reaches ${e.name} rows through a user other than their owner.`);
  return out;
}
