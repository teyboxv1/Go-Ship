import { requiredNote } from '../required-note';
import type { RcOp, unfilledForCreate } from './files';

/* The text of generated rule files: writes (create, update, status move) and lists. */

const FOOTER = [
  '',
  '/** Set to true when the TODOs above are built and tested. */',
  'export const done = false;',
  'export default rule;',
  '',
];

/** V1 (C5): an example that fits the column (a price is read from the database, a time is now). */
export const fillHint = (type: string) =>
  type === 'money' || type === 'numeric'
    ? ', e.g. from database prices'
    : type === 'timestamptz' || type === 'date'
      ? ', e.g. the current time'
      : '';

export function writeRule(op: RcOp, missing: ReturnType<typeof unfilledForCreate>) {
  return [
    "import type { Rule } from './types';",
    '',
    `/** Business rules for ${op.id}. Runs inside its transaction, before the write. */`,
    'const rule: Rule = async ({ tx, values, nested, input, viewer }) => {',
    ...requiredNote(op, 'tests/rules/').map((x) => `  // ${x}`),
    ...op.rules.map((r) => `  // TODO ${r}`),
    ...missing.map(({ group, f }) =>
      group
        ? `  // TODO set ${f.column} (${f.name}) on every row of nested.${group}${fillHint(f.type)}.`
        : `  // TODO set values.${f.column} (${f.name}) on the server${fillHint(f.type)}.`,
    ),
    '  void tx;',
    '  void nested;',
    '  void values;',
    '  void input;',
    '  void viewer;',
    '};',
    ...FOOTER,
  ];
}

/** A list's rule adds conditions every returned row must meet (its fixed filters already apply). */
export function listRule(op: RcOp) {
  return [
    "import type { Rule } from './types';",
    '',
    `/** Business rules for ${op.id}. Runs before the list query; \`input\` is the query string. */`,
    'const rule: Rule = async ({ where, input, viewer }) => {',
    ...requiredNote(op, 'tests/rules/').map((x) => `  // ${x}`),
    ...op.rules.map((r) => `  // TODO ${r}`),
    "  // e.g. where.push(sql`starts_at <= now() and ends_at > now()`) — import { sql } from 'drizzle-orm'.",
    '  void where;',
    '  void input;',
    '  void viewer;',
    '};',
    ...FOOTER,
  ];
}
