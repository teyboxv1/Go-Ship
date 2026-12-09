import type {
  ContractDraftAiOutput,
  ContractEntity,
  ContractRole,
  ContractTarget,
  Invariant,
  Operation,
  SpecRule,
  StateMachine,
} from '@go-ship/schemas';
import { parseConcurrency } from './draft-parse';
import { addExclusion } from './integrity/apply';
import { camel, findName, list, snake } from './names';
import { nestedInputs, parseWrites } from './nested';
import { AUTH_OP, isAccountTable } from './ownership';
import { inferEffect } from './versions/legacy-effect';
import { isMiss, resolveColumn, uniqueColumns, uniqueOf } from './resolve';

const LIST_OP = /^(list|search|browse|find|get\w*s$|filter)/i;
/** Totals and short fixed lists (analytics, live banners, featured) never need paging (gap 27). */
const SMALL_LIST = new Set(
  'analytics stats statistics summary report totals dashboard count counts live featured banner'.split(
    ' ',
  ),
);
const small = (id: string) =>
  snake(id)
    .split('_')
    .some((w) => SMALL_LIST.has(w));

/**
 * Operations from the draft: entities and roles resolved, the effect as the draft declared it.
 * Transport and idempotency are set once the whole contract is known (`transport.ts`).
 * A draft operation without an effect (drafts stored before C1 checkpoint B) gets structural
 * evidence first, then the legacy name rule, marked `legacy-inferred` — never `declared`.
 */
export function buildOperations(
  draft: ContractDraftAiOutput['operations'],
  entities: ContractEntity[],
  roles: ContractRole[],
  target: ContractTarget,
  stateMachines: StateMachine[],
): { operations: Operation[]; issues: string[] } {
  const issues: string[] = [];
  const entityNames = entities.map((e) => e.name);
  const roleNames = roles.map((r) => r.name);
  const seen = new Set<string>();
  const operations: Operation[] = [];
  for (const d of draft) {
    const id = camel(d.name);
    const ents = list(d.entities)
      .map((n) => findName(entityNames, n))
      .filter((n): n is string => !!n);
    if (!ents.length || seen.has(id)) {
      issues.push(
        !ents.length
          ? `Operation "${d.name}" names no known table — skipped.`
          : `Duplicate operation "${d.name}" — kept the first.`,
      );
      continue;
    }
    seen.add(id);
    const main = entities.find((e) => e.name === ents[0])!;
    // Sign-up / sign-in on the account table is the auth provider's flow, not a row write.
    if (AUTH_OP.test(id) && isAccountTable(main)) {
      issues.push(
        `${id} is a sign-in step: the auth provider handles it (see the auth routes), not a ${main.name} operation.`,
      );
      continue;
    }
    const writes = parseWrites(d.writes);
    const nested = d.kind === 'command' ? nestedInputs(id, writes.groups, main, entities) : null;
    if (nested) issues.push(...nested.issues);
    const parsed = parseConcurrency(d.concurrency, entities);
    if (parsed?.issue) issues.push(parsed.issue);
    for (const u of parsed?.unique ?? []) addUnique(entities, u);
    if (parsed?.overlap) addExclusion(entities, parsed.overlap, d.source.trim() || id);
    const transaction = parsed && { locks: parsed.locks, unique: parsed.unique };
    const query = d.kind === 'query';
    const op: Operation = {
      id,
      source: d.source.trim(),
      kind: d.kind,
      exposure: d.exposure,
      // Placeholder until `transportFor` (the whole contract is needed).
      transport: target === 'typescript' || target === 'laravel' ? 'http' : 'table',
      entities: ents,
      roles: list(d.roles)
        .map((r) => findName(roleNames, r))
        .filter((r): r is string => !!r),
      input: query ? [] : writes.fields,
      nested: nested?.nested ?? [],
      idempotent: query,
      rateClass: AUTH_OP.test(id)
        ? 'auth'
        : query
          ? /search|filter/i.test(id)
            ? 'search'
            : 'default'
          : 'write',
      pagination: query && LIST_OP.test(id) && !small(id) ? 'cursor' : 'none',
      ...(transaction ? { transaction } : {}),
      errors: query
        ? ['400 invalid filter', '401 not signed in', '403 not allowed']
        : [
            '400 invalid input',
            '401 not signed in',
            '403 not allowed',
            '404 not found',
            '409 conflict',
            '429 too many requests',
          ],
      effect: d.effect ?? 'read',
      effectSource: 'declared',
      target: { entity: ents[0]! },
      preconditions: [],
    };
    if (!d.effect) {
      const r = inferEffect({ stateMachines }, op);
      op.effect = r.effect;
      op.effectSource = r.source;
    }
    operations.push(op);
  }
  return { operations, issues };
}

/** `bookings(room_id,date)` → a unique group on that table (columns already resolved). */
function addUnique(entities: ContractEntity[], u: string) {
  const m = /^(\w+)\(([^)]*)\)$/.exec(u);
  const e = m && entities.find((x) => x.table === m[1]);
  if (!e) return;
  const cols = m[2]!.split(',').map((c) => resolveColumn(e, c));
  if (cols.some(isMiss)) return;
  const group = cols.map((c) => (isMiss(c) ? '' : c.column));
  if (!e.uniques.some((g) => uniqueColumns(e, g).join() === group.join()))
    e.uniques.push(uniqueOf(e, group));
}

const VERIFY = {
  constraint: 'pgtap',
  rls: 'pgtap',
  transaction: 'concurrency-test',
  service: 'unit',
  job: 'unit',
} as const;

/** Invariants from the draft, plus one per spec rule the draft missed (marked for review). */
export function buildInvariants(
  draft: ContractDraftAiOutput['invariants'],
  rules: SpecRule[],
): Invariant[] {
  const ruleIds = new Set(rules.map((r) => r.id));
  const ruleId = (s: string) => {
    const n = /(\d+)/.exec(s)?.[1];
    return n && ruleIds.has(`R${n}`) ? `R${n}` : s.trim();
  };
  const out: Invariant[] = draft.map((d, i) => ({
    id: `INV-${i + 1}`,
    source: ruleId(d.rule),
    statement: d.statement.trim(),
    enforcement: d.enforcement,
    location: d.location.trim(),
    verification: VERIFY[d.enforcement],
    testId: `T-INV-${i + 1}`,
    status: 'planned',
    needsReview: false,
    // C3: the draft's typed rule, verbatim; resolved by the typing pass (typing/index.ts).
    ...(d.kind && d.spec !== undefined
      ? { drafted: { kind: d.kind, spec: d.spec.trim(), critical: d.critical ?? false } }
      : d.critical
        ? { critical: true }
        : {}),
  }));
  const covered = new Set(out.map((x) => x.source));
  for (const r of rules.filter((x) => !covered.has(x.id))) {
    const n = out.length + 1;
    out.push({
      id: `INV-${n}`,
      source: r.id,
      statement: `${r.given} — when ${r.when}, then ${r.then}`,
      enforcement: 'service',
      location: '',
      verification: 'unit',
      testId: `T-INV-${n}`,
      status: 'planned',
      needsReview: true,
    });
  }
  return out;
}

export { applyOwnership } from './ownership';
