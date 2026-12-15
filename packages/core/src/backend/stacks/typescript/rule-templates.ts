import { requiredNote } from '../required-note';
import { requiredLines } from '../update-todo';
import type { RcOp, unfilledForCreate } from './files';

/* The text of generated rule files: writes (create, update, status move) and lists. */

/**
 * V1 (C5): `covers` lists the required rules the file implements, as Go Ship stated them. A new or
 * changed required rule is not in it, so the operation is refused (501) again until it is built.
 */
const footer = (op: RcOp) => [
  '',
  '/** Set to true when the TODOs above are built and tested. */',
  'export const done = false;',
  '/** The required rules this file implements. Go Ship refuses the action again when one is added or changed. */',
  `export const covers: string[] = ${JSON.stringify(requiredLines(op))};`,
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

export function writeRule(
  op: RcOp,
  missing: ReturnType<typeof unfilledForCreate>,
  todos: string[] = [],
) {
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
    ...todos.map((t) => `  // TODO ${t}`),
    '  void tx;',
    '  void nested;',
    '  void values;',
    '  void input;',
    '  void viewer;',
    '};',
    ...footer(op),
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
    ...footer(op),
  ];
}
