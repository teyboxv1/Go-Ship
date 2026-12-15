import type {
  BackendContractContent,
  Invariant,
  ManifestRule,
  SecurityStack,
} from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import { agentRules, requiredRules, stubbable } from '../rules/agent';
import { locationOps } from '../rules/critical';
import { unenforcedFor } from '../rules/unenforced';
import { isCritical } from '../typing/critical';
import { heldOperations } from '../validate/holds';
import { DB_RULE_SUITE_PATH } from '../stacks/db-rule-suite';
import { fileRole } from './files';

/*
 * C3-E: what the pack itself shows for each critical rule on one stack, read only from the
 * shipped files (never from a comment in the contract, a done flag or a test name the user
 * supplies):
 *   - compiled: a migration carries `goship:INV-n`, or the stack's contract.json lists the rule
 *     under `rules` (TypeScript, Laravel);
 *   - bound tests: pgTAP fixes every `[INV-n]` name in the shipped test file, and so does the
 *     own-server database-rule suite (C3-F, `tests/goship-db-rules.json`); the TypeScript and
 *     Laravel API cases build theirs from contract.json at run time, so for those the manifest
 *     records the fewest distinct tagged tests a complete run reports beyond the exact names.
 */

type C = BackendContractContent;

/** `'[INV-1] text'` literals of a pgTAP file (`''` is an escaped quote). */
const pgTapNames = (sql: string, tag: string) =>
  [...sql.matchAll(/'((?:[^']|'')*)'/g)]
    .map((m) => m[1]!.replace(/''/g, "'"))
    .filter((s) => s.startsWith('[') && s.includes(tag));

/** Case names of the own-server database-rule suite that carry the tag. */
function suiteNames(files: BackendFile[], tag: string): string[] {
  const f = files.find((x) => x.path === DB_RULE_SUITE_PATH);
  if (!f) return [];
  const suite = JSON.parse(f.content) as { cases: { name: string }[] };
  return suite.cases.map((c) => c.name).filter((n) => n.includes(tag));
}

interface RuntimeRules {
  capacity?: { rules: string[]; model: string; counter: string | null }[];
  derived?: { rules: string[] }[];
  preconditions?: { rules: string[] }[];
}

/** Tests the generated TypeScript / Laravel suites always build for a rule (see the runtime templates). */
function runtimeMin(rules: RuntimeRules, id: string): number {
  const has = (r: { rules: string[] }) => r.rules.includes(id);
  // capacity-cases.ts / TriggerRulesTest.php: a counted (`remaining`) rule always gets the
  // "skips the API" case; a `total` rule gets no server-stack test.
  const capacity = (rules.capacity ?? []).some(
    (r) => has(r) && r.model === 'remaining' && r.counter,
  );
  const derived = (rules.derived ?? []).some(has);
  const pre = (rules.preconditions ?? []).some(has);
  return capacity || derived || pre ? 1 : 0;
}

function runtimeRules(files: BackendFile[]): RuntimeRules | null {
  const f = files.find((x) => fileRole(x.path) === 'contract');
  if (!f) return null;
  return (JSON.parse(f.content) as { rules?: RuntimeRules }).rules ?? {};
}

const marked = (files: BackendFile[], id: string) =>
  files.some(
    (f) => fileRole(f.path) === 'migration' && new RegExp(`goship:${id}(?![0-9])`).test(f.content),
  );

/** Is this rule what keeps an operation held? */
function holds(c: C, v: Invariant): string[] {
  const held = heldOperations(c);
  return c.operations
    .filter(
      (o) =>
        held.has(o.id) &&
        (locationOps(c, v).some((x) => x.id === o.id) || unenforcedFor(c, o).includes(v)),
    )
    .map((o) => o.id);
}

/**
 * V1: built operations whose own code must enforce this rule (rules/agent.ts). A required rule
 * counts only where the stack ships its fail-closed stub; elsewhere it stays unsupported.
 */
function agentOps(c: C, v: Invariant): string[] {
  const held = heldOperations(c);
  return c.operations
    .filter(
      (o) =>
        !held.has(o.id) &&
        agentRules(c, o).includes(v) &&
        (stubbable(c) || !requiredRules(c, o).includes(v)),
    )
    .map((o) => o.id);
}

function binding(c: C, v: Invariant, stack: SecurityStack, files: BackendFile[]): ManifestRule {
  const tag = `[${v.id}]`;
  const base = { id: v.id, statement: v.statement, tag, names: [] as string[], min: 0 };
  const rules = runtimeRules(files);
  const inContract =
    !!rules &&
    [...(rules.capacity ?? []), ...(rules.derived ?? []), ...(rules.preconditions ?? [])].some(
      (r) => r.rules.includes(v.id),
    );
  if (!marked(files, v.id) && !inContract) {
    const built = agentOps(c, v);
    if (built.length)
      return {
        ...base,
        min: 1,
        generation: 'agent',
        reason: `requires implementation in ${built.join(', ')}: the app's own code enforces it; its acceptance tests are yours, named ${tag}`,
      };
    const ops = holds(c, v);
    // V1: a permission rule typed against confirmed, enforced permissions is enforced by their
    // generated row rules (checked by the security tests), not by an artifact of its own.
    if (!ops.length && v.spec?.kind === 'grant' && v.typing?.state === 'typed')
      return {
        ...base,
        generation: 'unbound',
        reason: `enforced by the permissions you confirmed (${v.spec.grants.join(', ')}); the generated security tests check those permissions, no test carries ${tag}`,
      };
    return ops.length
      ? { ...base, generation: 'held', reason: `not compiled; it holds ${ops.join(', ')}` }
      : {
          ...base,
          generation: 'unsupported',
          reason: `${v.enforcement} rule${v.spec ? ` (${v.spec.kind})` : ''}: Go Ship generates no artifact for it`,
        };
  }
  const names =
    stack === 'supabase'
      ? files.filter((f) => fileRole(f.path) === 'test').flatMap((f) => pgTapNames(f.content, tag))
      : suiteNames(files, tag);
  const min = stack === 'supabase' || !rules ? 0 : runtimeMin(rules, v.id);
  return names.length + min
    ? {
        ...base,
        names,
        min,
        generation: 'bound',
        reason: `${names.length + min} generated test(s) carry ${tag}`,
      }
    : {
        ...base,
        generation: 'unbound',
        reason: `its artifact ships, but no generated ${stack} test carries ${tag}`,
      };
}

/**
 * The confirmed requirements the app's own code must enforce on a built operation ("at most 14
 * days", "not your own tool"): each needs its own acceptance tests, like any other agent rule.
 */
function requirementRules(c: C): ManifestRule[] {
  const held = heldOperations(c);
  const built = (id: string) => !held.has(id) && c.operations.some((o) => o.id === id);
  return (c.requirements ?? []).flatMap((r) => {
    const ops = r.required.filter(built);
    return ops.length
      ? [
          {
            id: r.id,
            statement: r.checks.join('; '),
            tag: `[${r.id}]`,
            names: [],
            min: 1,
            generation: 'agent' as const,
            reason: `requires implementation in ${ops.join(', ')}: a requirement of your confirmed spec Go Ship does not enforce; its acceptance tests are yours, named [${r.id}]`,
          },
        ]
      : [];
  });
}

/**
 * Every critical rule of the contract, as the shipped files of one stack bind it. V1: plus every
 * rule an operation requires (it refuses the operation until built), critical or not.
 */
export function ruleBindings(c: C, stack: SecurityStack, files: BackendFile[]): ManifestRule[] {
  const required = new Set(c.operations.flatMap((o) => requiredRules(c, o)));
  return [
    ...c.invariants
      .filter((v) => isCritical(c, v) || required.has(v))
      .map((v) => binding(c, v, stack, files)),
    ...requirementRules(c),
  ];
}
