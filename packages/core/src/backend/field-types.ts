import type { BuildSpecContent, ContractField } from '@go-ship/schemas';
import { findName, snake } from './names';

type SpecField = BuildSpecContent['entities'][number]['fields'][number];

const MONEY = /(price|amount|total|cost|fee|balance|subtotal|refund|payout|salary)/i;
const PII =
  /(email|phone|mobile|address|passport|national.?id|birth|dob|full.?name|first.?name|last.?name)/i;
/** What the shop pays or keeps to itself: never in a shopper's or guest's response (S5 gap 40). */
const STAFF_ONLY =
  /^(internal|admin|staff)[A-Z_]|(Internal|Secret|Token|Hash)$|^(cost|costPrice|margin|profit|supplier\w*|wholesale\w*)$/;
const SERVER_ONLY =
  /^(status|total|subtotal|owner|created_?at|updated_?at|created_?by|paid_?at|confirmed_?at)$/i;

/**
 * Turns a build-spec field ("number", "enum(a|b)", "Room id", "list of Tag") into a typed column.
 * Lists of another entity are returned as `ref` with `notes: many` — the caller decides on a
 * junction table; lists of plain values become `jsonb` flagged for normalization review.
 */
export function fieldFromSpec(f: SpecField, entities: string[]): ContractField {
  const t = f.type.trim();
  const lower = t.toLowerCase();
  const name = f.name;
  const base = {
    name,
    column: snake(name),
    nullable:
      /optional|nullable|\?$/.test(`${lower} ${f.notes.toLowerCase()}`) ||
      // Set only sometimes: "unique if set", "when scope is product", "either email or mobile".
      /\b(if (set|given|provided|any)|when|either|only (for|if|when)|unless)\b/i.test(f.notes) ||
      // V1 (C5): a time a later step records ("set on approve/decline", "set by the borrower"):
      // empty until then, so a new row can be created without inventing it.
      (/date|time/.test(lower) &&
        /\bset (on|by|after|when|once|at)\b/i.test(f.notes) &&
        !/\b(server|system)\b/i.test(f.notes)) ||
      // The target of a scoped choice ("all products" has none): Offer.targetId next to Offer.scope.
      /^target/i.test(name) ||
      /(notes?|comment|description|bio|image|photo|avatar|logo|url|website|middle_?name|reason|cancel)/i.test(
        name,
      ),
    unique: /\bunique\b/i.test(f.notes),
    pii: PII.test(name),
    serverOnly: SERVER_ONLY.test(name),
    staffOnly:
      STAFF_ONLY.test(name) || /\b((staff|admin|internal)[ -]only|internal)\b/i.test(f.notes),
    notes: f.notes,
  };

  const enumMatch = /^enum\s*\(([^)]*)\)/i.exec(t);
  if (enumMatch) {
    const values = enumMatch[1]!
      .split(/[|,]/)
      .map((v) => snake(v.trim()))
      .filter(Boolean);
    return { ...base, type: 'enum', enumValues: values };
  }

  const listOf = /^(list|array)\s+of\s+(.+)$/i.exec(t);
  if (listOf) {
    const target = findName(entities, listOf[2]!.replace(/\s+ids?$/i, ''));
    return target
      ? { ...base, type: 'ref', ref: target, notes: `many ${f.notes}`.trim() }
      : {
          ...base,
          type: 'jsonb',
          notes: `multi-valued — review for a child table. ${f.notes}`.trim(),
        };
  }

  const refTarget = findName(entities, t.replace(/\s*(id|ref|reference)$/i, ''));
  if (refTarget && (/\b(id|ref|reference)$/i.test(t) || refTarget.toLowerCase() === lower)) {
    const column = /_?id$/i.test(snake(name)) ? snake(name) : `${snake(name)}_id`;
    return { ...base, column, type: 'ref', ref: refTarget, onDelete: 'restrict' };
  }

  // Several values in one field (`images: string[]`, `statusHistory: array`): JSON, never a short
  // text column a 5-image product cannot fit in (S5 gap 25).
  if (
    /\[\]$|^(array|list)\b/.test(lower) ||
    (/^(string|text)$/.test(lower) && /(images|photos|gallery|history|lines|tags)$/i.test(name))
  )
    return {
      ...base,
      type: 'jsonb',
      notes: `multi-valued — review for a child table. ${f.notes}`.trim(),
    };

  // `categoryId: string` names another table: a real foreign key, not free text (S5 gap 24).
  const idOf = /^(.+?)_?Id$/.exec(name);
  const idTarget = idOf && /^(string|text|uuid|id)$/.test(lower) && findName(entities, idOf[1]!);
  if (idTarget) return { ...base, type: 'ref', ref: idTarget, onDelete: 'restrict' };

  if (/^(id|uuid)$/i.test(name) || lower === 'uuid') return { ...base, type: 'uuid' };
  if (/bool/.test(lower)) return { ...base, type: 'bool' };
  if (/(date.?time|timestamp|time)/.test(lower) || /At$/.test(name))
    return { ...base, type: 'timestamptz' };
  if (/date/.test(lower)) return { ...base, type: 'date' };
  if (/(number|int|decimal|float|money|currency)/.test(lower)) {
    if (MONEY.test(name) || /money|currency/.test(lower)) return { ...base, type: 'money' };
    return {
      ...base,
      type: /(int|count|quantity|qty|seats|stock|guests)/i.test(`${lower} ${name}`)
        ? 'int'
        : 'numeric',
    };
  }
  if (/(json|object|map)/.test(lower)) return { ...base, type: 'jsonb' };
  return { ...base, type: 'text' };
}
