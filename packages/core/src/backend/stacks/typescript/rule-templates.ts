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
        ? `  // TODO set ${f.column} (${f.name}) on every row of nested.${group}, e.g. from database prices.`
        : `  // TODO set values.${f.column} (${f.name}) on the server, e.g. from database prices.`,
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
