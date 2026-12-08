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

export function questionOf(d: PermissionDecisionView, t: Copy): string {
  const rows = fill(t[`rows_${d.rows.kind}`]!, {
    entity: d.entity,
    tenant: d.rows.tenant ?? '',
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
