import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { uniqueColumns } from './resolve';

/*
 * The database structure of a contract (C1 checkpoint B safety guard): tables, columns, keys,
 * uniques, checks and exclusions — what a deployed database already has. Access rules, functions
 * and adapters are not structure: the security update (C0) and `create or replace` cover those.
 *
 * Until checkpoint C generates migration deltas, a compiler upgrade that would change this
 * structure for a project with an earlier revision is held, so no pack implies that its full
 * migration can be applied over a deployed database.
 */

type C = Pick<BackendContractContent, 'entities'>;

function entityLines(e: ContractEntity): string[] {
  const t = e.table;
  const fields = e.fields.map((f) =>
    [
      `${t}.${f.column}`,
      f.type,
      f.ref ?? '',
      (f.enumValues ?? []).join('|'),
      f.onDelete ?? '',
      f.nullable ? 'null' : 'not null',
      f.unique ? 'unique' : '',
      f.caseInsensitive ? 'ci' : '',
      f.derived ? JSON.stringify(f.derived) : '',
    ].join(' '),
  );
  return [
    `${t} ${e.softDelete ? 'soft-delete' : ''} ${e.audit ? 'audit' : ''}`,
    ...fields,
    ...e.uniques.map((g) => `${t} unique(${uniqueColumns(e, g).join(',')})`),
    ...e.checks.map((x) => `${t} check ${JSON.stringify(x)}`),
    ...e.exclusions.map((x) => `${t} exclude ${JSON.stringify(x)}`),
  ];
}

/** The structure as sorted lines (stable across versions: uniques are compared as columns). */
export const structureOf = (c: C): string[] => c.entities.flatMap(entityLines).sort();

/** Lines present in only one of the two structures; [] when they are the same. */
export function structureDelta(prev: C, next: C): string[] {
  const a = new Set(structureOf(prev));
  const b = new Set(structureOf(next));
  return [
    ...[...a].filter((x) => !b.has(x)).map((x) => `- ${x}`),
    ...[...b].filter((x) => !a.has(x)).map((x) => `+ ${x}`),
  ];
}
