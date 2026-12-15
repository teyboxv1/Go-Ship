import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { mineSql } from '../operation-scope';
import { relatedNames } from '../related-names';

/* What one list returns beyond its table's read rules: whose rows it is for, and linked names. */

type C = BackendContractContent;

/** The own-rows condition of a personal list ("my tools"), as SQL; nothing for other lists. */
export function mine(c: C, op: Operation, e: ContractEntity) {
  const sql = mineSql(c, op, e);
  return sql ? { mine: sql } : {};
}

/** Whose rows a list is for, and the names it shows for linked rows; left out when neither. */
export function reads(c: C, op: Operation) {
  const related = relatedNames(c, op);
  return {
    ...(op.ownRows ? { ownRows: op.ownRows.columns } : {}),
    ...(related.length ? { related } : {}),
  };
}
