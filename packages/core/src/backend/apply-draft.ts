import type {
  ContractDraftAiOutput,
  ContractEntity,
  ContractRole,
  ContractTarget,
  Invariant,
  Operation,
  SpecRule,
} from '@go-ship/schemas';
import { parseConcurrency } from './draft-parse';
import { addExclusion } from './integrity/apply';
import { camel, findName, list } from './names';

const AUTH_OP = /^(sign|log|register|reset|verify|otp|password|confirmEmail)/i;
const LIST_OP = /^(list|search|browse|find|get\w*s$|filter)/i;

/** Operations from the draft: entities and roles resolved, transport and safety derived by code. */
export function buildOperations(
  draft: ContractDraftAiOutput['operations'],
  entities: ContractEntity[],
  roles: ContractRole[],
  target: ContractTarget,
  moneyHigh: boolean,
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
    const parsed = parseConcurrency(d.concurrency, entities);
    for (const u of parsed?.unique ?? []) addUnique(entities, u);
    if (parsed?.overlap) addExclusion(entities, parsed.overlap, d.source.trim() || id);
    const transaction = parsed && { locks: parsed.locks, unique: parsed.unique };
    const critical =
      d.kind === 'command' &&
      (!!transaction || (moneyHigh && /pay|checkout|order|book|refund/i.test(id)));
    const query = d.kind === 'query';
    operations.push({
      id,
      source: d.source.trim(),
      kind: d.kind,
      exposure: d.exposure,
      transport:
        target === 'typescript' || target === 'laravel'
          ? 'http'
          : d.exposure === 'internal'
            ? 'edge'
            : critical
              ? 'rpc'
              : 'table',
      entities: ents,
      roles: list(d.roles)
        .map((r) => findName(roleNames, r))
        .filter((r): r is string => !!r),
      input: query ? [] : list(d.writes).map(camel),
      idempotent: query || critical,
      rateClass: AUTH_OP.test(id)
        ? 'auth'
        : query
          ? /search|filter/i.test(id)
            ? 'search'
            : 'default'
          : 'write',
      pagination: query && LIST_OP.test(id) ? 'cursor' : 'none',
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
    });
  }
  return { operations, issues };
}

/** `bookings(room_id,date)` → a unique group on that table. */
function addUnique(entities: ContractEntity[], u: string) {
  const m = /^(\w+)\(([^)]*)\)$/.exec(u);
  const e = m && entities.find((x) => x.table === m[1]);
  if (!e) return;
  const cols = m[2]!.split(',');
  if (!e.uniques.some((g) => g.join() === cols.join())) e.uniques.push(cols);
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
