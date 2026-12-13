import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { ownerColumn, ownerParent } from '../resolve';
import { q } from './sql';

type C = BackendContractContent;

/**
 * SQL that is true when the signed-in user owns the row. Ownership through parents nests one
 * subquery per level (order line → order → customer), each with its own alias.
 */
export function ownExpr(c: C, e: ContractEntity, depth = 0, row = q(e.table)): string {
  if (e.owner.via === 'self') return `${row}.${q(ownerColumn(e))} = auth.uid()`;
  if (e.owner.via !== 'relation' || depth > 2) return 'false';
  const fk = ownerColumn(e);
  const parent = ownerParent(c.entities, e);
  if (!parent || !fk) return 'false';
  const alias = `p${depth + 1}`;
  return `exists (select 1 from public.${q(parent.table)} ${alias} where ${alias}.id = ${row}.${q(fk)} and ${ownExpr(c, parent, depth + 1, alias)})`;
}
