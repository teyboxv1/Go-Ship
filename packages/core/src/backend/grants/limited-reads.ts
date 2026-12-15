import type { DraftPermission } from '@go-ship/schemas';

/*
 * V1 (C5): a query whose rule says it shows only some fields of other people's rows ("an
 * availability calendar returns only startDate,endDate of Booking where status in approved,…")
 * needs a read permission the draft did not propose. Go Ship proposes exactly that read —
 * those fields, that slice, nothing about who the rows belong to — for the owner to decide.
 * It is never confirmed here, and it widens nothing that was confirmed.
 */

interface DraftRule {
  rule: string;
  kind?: string;
  spec?: string;
}
interface DraftOp {
  name: string;
  roles: string;
}

const LIMITED =
  /^\s*(\w+)\s*:\s*returns only\s+([\w\s,]+?)\s+of\s+(\w+)(?:\s+where\s+(\w+)\s+in\s+([\w,|\s]+?))?(?:\s+for\b.*)?\s*$/i;

const split = (s: string, by: RegExp) =>
  s
    .split(by)
    .map((x) => x.trim())
    .filter(Boolean);

/** `op: returns only f1,f2 of Entity where field in a,b`, parsed; null for any other spec. */
export function limitedRead(spec: string) {
  const m = LIMITED.exec(spec);
  if (!m) return null;
  return {
    operation: m[1]!,
    fields: split(m[2]!, /,/),
    entity: m[3]!,
    where: m[4] ? { field: m[4], values: split(m[5]!, /[,|]/) } : null,
  };
}

/** Read permissions to propose for queries whose rule shows only some fields of others' rows. */
export function limitedReads(rules: DraftRule[], ops: DraftOp[]): DraftPermission[] {
  return rules.flatMap((r) => {
    const m = r.kind === 'service' && r.spec ? limitedRead(r.spec) : null;
    const op = m && ops.find((o) => o.name === m.operation);
    if (!m || !op) return [];
    const fields = m.fields.join(', ');
    const slice = m.where ? `${m.where.field}=${m.where.values.join('|')}` : '';
    return op.roles
      .split(',')
      .map((s) => s.trim())
      .filter((role) => role && role !== 'server')
      .map((role) => ({
        role,
        entity: m.entity,
        actions: 'read',
        scope: 'all' as const,
        via: '',
        fields,
        where: slice,
        reason: `${op.name} shows only ${fields} of other people's ${m.entity} rows (${r.rule}), never who they belong to.`,
        critical: true,
      }));
  });
}
