import type { BackendContractContent } from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import { invariantCases } from '../compile/invariants/pgtap';
import type { RuleCase } from '../compile/invariants/cases';
import { fixtureRows } from '../compile/pgtap';
import { USER_A, USER_B } from '../compile/pgtap-fixtures';

/*
 * C3-F: the `[INV-n]` cases of typed database rules for the own-server stacks (TypeScript,
 * Laravel). The same cases Supabase's pgTAP runs, built by the same compiler, as data the stack's
 * test runner executes on its own migrations: each case in a transaction that is rolled back, on
 * the fixture rows. The signed-in direct-path cases need Supabase roles and stay Supabase only.
 * An artifact is included only when its `goship:INV-n` marker ships in this stack's migrations,
 * so a rule the stack does not compile never gets a test that pretends otherwise.
 */

export const DB_RULE_SUITE_PATH = 'tests/goship-db-rules.json';

/** Kinds the database enforces on every path (capacity and derived have server-stack cases). */
const DB_KINDS = new Set(['unique', 'check', 'exclusion', 'reference', 'immutable', 'transition']);

export interface DbRuleCase {
  name: string;
  kind: 'throws' | 'lives' | 'ok';
  sql: string;
  /** SQLSTATE a `throws` case expects. */
  code?: string;
}

export interface DbRuleSuite {
  /** Users A and B (every personal fixture row is B's); the runner creates them its own way. */
  users: string[];
  setup: string[];
  cases: DbRuleCase[];
}

function serverCase(c: RuleCase): DbRuleCase[] {
  if (c.kind === 'throws') return [{ name: c.name, kind: 'throws', sql: c.sql, code: c.code }];
  if (c.kind === 'lives') return [{ name: c.name, kind: 'lives', sql: c.sql }];
  if (c.kind === 'ok') return [{ name: c.name, kind: 'ok', sql: `select (${c.expr}) as ok` }];
  return [];
}

/** Names are test identities: a repeated one gets ` (2)`, ` (3)` so each result is its own. */
function uniqueNames(cases: DbRuleCase[]): DbRuleCase[] {
  const seen = new Map<string, number>();
  return cases.map((x) => {
    const n = (seen.get(x.name) ?? 0) + 1;
    seen.set(x.name, n);
    return n === 1 ? x : { ...x, name: `${x.name} (${n})` };
  });
}

export function dbRuleSuite(c: BackendContractContent, migrations: BackendFile[]): DbRuleSuite {
  const { ordered, ids, setup } = fixtureRows(c);
  const ships = (id: string) =>
    migrations.some((f) => new RegExp(`goship:${id}(?![0-9])`).test(f.content));
  const cases = invariantCases(c, ordered, ids)
    .filter((g) => DB_KINDS.has(g.artifact.kind) && g.artifact.ids.every(ships))
    .flatMap((g) => g.cases.flatMap(serverCase));
  return {
    users: [USER_A, USER_B],
    // Supabase's sign-in table is not the own server's: the runner inserts A and B itself.
    setup: setup.filter((s) => !s.includes('auth.users')),
    cases: uniqueNames(cases),
  };
}

/** The suite file, or nothing when the stack compiles no database rule. */
export function dbRuleSuiteFiles(c: BackendContractContent, migrations: BackendFile[]) {
  const suite = dbRuleSuite(c, migrations);
  return suite.cases.length
    ? [{ path: DB_RULE_SUITE_PATH, content: `${JSON.stringify(suite, null, 2)}\n` }]
    : [];
}
