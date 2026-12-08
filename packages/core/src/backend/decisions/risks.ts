import type { BackendContractContent, Grant, PermissionRisk } from '@go-ship/schemas';
import { tenantPath } from '../access/tenant-path';
import { allowedFields } from '../grants/fields';
import { crossOwner } from '../grants/paths';

/*
 * C2-E: the structural reasons a permission is risky, as codes the UI words per language (the
 * same facts as `criticalBecause`, which stays the English source). Never from role names.
 * Broad access to private or sensitive rows needs an explicit acknowledgement before confirming.
 */

type C = Pick<BackendContractContent, 'entities' | 'roles' | 'stateMachines'>;

export function riskFlags(c: C, g: Grant): PermissionRisk[] {
  const e = c.entities.find((x) => x.name === g.entity);
  const out: PermissionRisk[] = [];
  if (g.markedCritical) out.push('marked');
  if (!e) return out;
  if (e.owner.via === 'self' || e.owner.via === 'relation') out.push('owned-rows');
  const path = tenantPath(c, e);
  if (path.kind === 'self' || path.kind === 'path' || e.owner.via === 'tenant')
    out.push('tenant-rows');
  const reached = allowedFields(c, g);
  const table = e;
  const hits = (pick: (f: (typeof table.fields)[number]) => boolean) =>
    table.fields.some(
      (f) => pick(f) && (g.action === 'delete' || reached.has(`${table.name}.${f.name}`)),
    );
  if (hits((f) => f.pii)) out.push('personal-data');
  if (hits((f) => f.staffOnly)) out.push('staff-only');
  if (hits((f) => f.type === 'money')) out.push('money');
  const broad = g.principal.kind === 'anonymous' || g.principal.kind === 'signed-in';
  if (broad && g.scope.kind === 'all') out.push('everyone-all-rows');
  if (broad && g.action !== 'read') out.push('everyone-writes');
  if (crossOwner(c, g)) out.push('cross-owner');
  return out;
}

const PRIVATE: PermissionRisk[] = ['owned-rows', 'tenant-rows', 'personal-data', 'staff-only'];

/**
 * Unrestricted access to private or sensitive resources: every row of a table that belongs to
 * users or tenants or holds sensitive fields, access for everyone, or rows through another user.
 */
export function needsAcknowledgement(g: Grant, risks: PermissionRisk[]): boolean {
  if (risks.includes('everyone-writes') || risks.includes('cross-owner')) return true;
  if (risks.includes('everyone-all-rows') && risks.some((r) => r !== 'everyone-all-rows'))
    return true;
  return g.scope.kind === 'all' && risks.some((r) => PRIVATE.includes(r) || r === 'money');
}
