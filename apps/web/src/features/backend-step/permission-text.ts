import type { PermissionDecisionView } from '@go-ship/schemas';

/*
 * C2-E presentation only: a permission's question in the page's language, from its typed parts
 * (who, action, rows, fields). No decision is made here; the server decides every state.
 */

type Copy = Record<string, string>;

export const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

export function whoOf(d: PermissionDecisionView, t: Copy): string {
  if (d.who.kind === 'role') return fill(t.who_role!, { role: d.who.role });
  return d.who.kind === 'signed-in' ? t.who_signed_in! : t.who_anonymous!;
}

/** The person a one-link own path names (`Booking.borrowerId` → "borrower"), as the server does. */
const personOf = (path: string[]): string | null => {
  const field = path.length === 1 ? path[0]!.split('.')[1] : undefined;
  if (!field || field === 'id') return null;
  return field
    .replace(/Id$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
};

export function questionOf(d: PermissionDecisionView, t: Copy): string {
  const person = d.rows.kind === 'own' ? personOf(d.rows.path) : null;
  const rows = fill(t[person ? 'rows_own_as' : `rows_${d.rows.kind}`]!, {
    entity: d.entity,
    tenant: d.rows.tenant ?? '',
    person: person ?? '',
  });
  const fields =
    d.fields === 'all'
      ? ''
      : ` (${d.fields.length ? fill(t.fieldsList!, { fields: d.fields.join(t.listSep) }) : t.fieldsNone})`;
  const conditions = d.conditions.length
    ? ` — ${t.detailsConditions} ${d.conditions.join(t.listSep)}`
    : '';
  const sentence =
    (d.who.kind !== 'role' && t[`sentence_${d.who.kind.replace('-', '_')}`]) || t.sentence!;
  return `${fill(sentence, { who: whoOf(d, t), verb: t[`verb_${d.action}`]!, rows })}${fields}${conditions}`;
}

export const riskText = (risk: string, t: Copy) => t[`risk_${risk.replace(/-/g, '_')}`] ?? risk;
