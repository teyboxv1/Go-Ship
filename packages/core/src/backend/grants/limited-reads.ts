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

/** Read permissions to propose for queries whose rule shows only some fields of others' rows. */
export function limitedReads(rules: DraftRule[], ops: DraftOp[]): DraftPermission[] {
  return rules.flatMap((r) => {
    const m = r.kind === 'service' && r.spec ? LIMITED.exec(r.spec) : null;
    const op = m && ops.find((o) => o.name === m[1]);
    if (!m || !op) return [];
    const fields = m[2]!
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
    const slice = m[4]
      ? `${m[4]}=${m[5]!
          .split(/[,|]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .join('|')}`
      : '';
    return op.roles
      .split(',')
      .map((s) => s.trim())
      .filter((role) => role && role !== 'server')
      .map((role) => ({
        role,
        entity: m[3]!,
        actions: 'read',
        scope: 'all' as const,
        via: '',
        fields,
        where: slice,
        reason: `${op.name} shows only ${fields} of other people's ${m[3]} rows (${r.rule}), never who they belong to.`,
        critical: true,
      }));
  });
}
