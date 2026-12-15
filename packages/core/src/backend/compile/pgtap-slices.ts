import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { apart, asUser, copyRow, rowId } from './pgtap-fixtures';
import { lit, q } from './sql';

/* pgTAP for policy slices: guests see published rows only, never the drafts. */

type C = BackendContractContent;

/** Column → SQL value every guest/user read slice of this table asks for (`published = true`). */
export function inSlice(c: C, e: ContractEntity): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of c.policies.filter((x) => x.entity === e.name && x.action === 'read'))
    for (const w of p.where ?? []) out[w.column] = lit(w.value);
  return out;
}

/** The opposite value of a slice (`published = false`, another status), or null when unknown. */
export function outside(e: ContractEntity, column: string, value: string): string | null {
  const f = e.fields.find((x) => x.column === column);
  if (f?.type === 'bool') return value === 'true' ? 'false' : 'true';
  const other = f?.enumValues?.find((v) => v !== value);
  return other ? lit(other) : null;
}

const hiddenId = (ordered: ContractEntity[], e: ContractEntity) => rowId(ordered.indexOf(e), 4);

function sliced(c: C, ordered: ContractEntity[]) {
  return ordered.flatMap((e) => {
    const first = Object.entries(inSlice(c, e))[0];
    const value = first && outside(e, first[0], first[1].replace(/^'|'$/g, ''));
    return first && value
      ? [{ e, column: first[0], value, shown: first[1].replace(/^'|'$/g, '') }]
      : [];
  });
}

/** Setup: one copy of each sliced fixture row that falls outside the slice (a draft). */
export function hiddenRows(c: C, ordered: ContractEntity[], ids: Map<string, string>): string[] {
  return sliced(c, ordered).map(
    // V1 (C5): the copy keeps clear of a no-overlap rule (a pending booking on the same dates).
    (x) =>
      `${copyRow(x.e, ids.get(x.e.name)!, hiddenId(ordered, x.e), { ...apart(x.e, 800), [x.column]: x.value })};`,
  );
}

/** Guests never see that draft row. */
export function hiddenTests(c: C, ordered: ContractEntity[]): string[] {
  return sliced(c, ordered).map((x) =>
    asUser(
      null,
      `select is((select count(*) from public.${q(x.e.table)} where id = ${lit(hiddenId(ordered, x.e))}), 0::bigint, ${lit(`guests never see ${x.e.table} rows unless ${x.column} = ${x.shown}`)});`,
    ),
  );
}
