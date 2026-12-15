import type {
  BackendContractContent,
  BuildSpecContent,
  CapabilityProfile,
  ContractDraftAiOutput,
  ContractEntity,
  StateMachine,
  TargetSelection,
} from '@go-ship/schemas';
import { applyOwnership, buildInvariants, buildOperations } from './apply-draft';
import { authFor, deriveEntities, deriveRoles } from './derive';
import { derivePolicies } from './policies';
import {
  deriveEnvironment,
  deriveIntegrations,
  deriveJobs,
  deriveRetention,
  deriveStorage,
} from './derive-extras';
import { parseQueryPattern, parseStateMachine } from './draft-parse';
import { linkNestedChildren } from './nested';
import { ownAccountTables, relaxAccountTables } from './ownership';
import {
  applyDraftRules,
  checksFromNotes,
  defaultTextLimits,
  detectCurrency,
} from './integrity/apply';
import { grantsFromDraft } from './grants/from-draft';
import { limitedReads } from './grants/limited-reads';
import { ownerPath } from './resolve';
import { specRequirements } from './rules/requirements';
import { needsIdempotency, transportFor } from './transport';

/** Bump when compiled output changes for the same inputs (part of the cache basis). */
export const CONTRACT_COMPILER_VERSION = 'c4.h';

export interface CompileInput {
  spec: BuildSpecContent;
  caps: CapabilityProfile;
  selection: TargetSelection;
  guestAllowed: boolean;
  draft: ContractDraftAiOutput;
}

/** Tables and roles by code — what the AI draft is asked to build on. */
export function contractSkeleton(spec: BuildSpecContent) {
  return { entities: deriveEntities(spec), roles: deriveRoles(spec) };
}

/**
 * Compiles the Backend Contract: code-derived structure + the AI's judgment parts, every rule
 * traced to an invariant. Pure and deterministic — same inputs, same contract.
 */
export function compileContract(i: CompileInput): BackendContractContent {
  const { entities, roles } = contractSkeleton(i.spec);
  // An order's lines need their link to the order before ownership is read.
  linkNestedChildren(i.draft.operations, entities);
  // Account tables first: a row pointing at the user's own account row is owned by that user.
  ownAccountTables(entities, i.draft.operations);
  const issues = applyOwnership(
    entities,
    i.draft.ownership,
    roles.map((r) => r.name),
  );
  relaxAccountTables(entities);
  // A child row (an order line) is owned through its parent when the draft says nothing.
  for (const e of entities.filter((x) => x.owner.via === 'none')) {
    const fk = e.fields.find((f) => f.type === 'ref' && /^Parent row/.test(f.notes));
    const parent = fk && entities.find((p) => p.name === fk.ref && p.owner.via !== 'none');
    if (parent && fk) e.owner = { via: 'relation', path: ownerPath(e, fk.column, parent) };
  }
  const stateMachines = collect(
    i.draft.stateMachines,
    (l) => parseStateMachine(l, entities),
    issues,
  );
  stateMachines.push(...missingStateMachines(entities, stateMachines));
  const ops = buildOperations(
    i.draft.operations,
    entities,
    roles,
    i.selection.target,
    stateMachines,
  );
  // Rules the database enforces itself: checks, calculated columns, limits from the notes, text caps.
  issues.push(...applyDraftRules(entities, i.draft.checks ?? [], i.draft.derived ?? []));
  issues.push(...checksFromNotes(entities, i.spec));
  defaultTextLimits(entities);
  const hasMoney = entities.some((e) => e.fields.some((f) => f.type === 'money'));
  const queryPatterns = collect(
    i.draft.queryPatterns,
    (l, n) => parseQueryPattern(l, entities, n + 1),
    issues,
  );
  const invariants = buildInvariants(i.draft.invariants, i.spec.rules);
  // C1: transport from the operation's effect and structure, never its name (transport.ts).
  const moneyHigh = i.caps.money.level === 'high';
  const whole = { entities, stateMachines, invariants, queryPatterns };
  for (const o of ops.operations) {
    o.transport = transportFor(whole, o, i.selection.target, moneyHigh);
    o.idempotent = needsIdempotency(whole, o, moneyHigh);
  }
  const integrations = deriveIntegrations(i.caps);

  // C2-A: the draft's permission lines become grant proposals (data only; policies decide access).
  // V1 (C5): plus the field-limited reads a query's rule needs (proposed, for the owner to decide).
  const permitted = grantsFromDraft({ entities, roles, stateMachines }, [
    ...(i.draft.permissions ?? []),
    ...limitedReads(i.draft.invariants, i.draft.operations),
  ]);
  issues.push(...permitted.issues);
  const requirements = specRequirements(
    { ...whole, operations: ops.operations, policies: [], target: i.selection.target },
    i.spec.rules,
  );
  return {
    version: 4,
    compilerVersion: CONTRACT_COMPILER_VERSION,
    target: i.selection.target,
    ...(i.selection.variant ? { variant: i.selection.variant } : {}),
    reasons: i.selection.reasons,
    blocked: i.selection.blocked,
    capabilities: i.caps,
    entities,
    queryPatterns,
    roles,
    auth: authFor(i.selection.target, i.guestAllowed),
    policies: derivePolicies({
      entities,
      operations: ops.operations,
      stateMachines,
      queryPatterns,
    }),
    operations: ops.operations,
    stateMachines,
    invariants,
    ...(requirements.length ? { requirements } : {}),
    integrations,
    storage: deriveStorage(i.caps),
    jobs: deriveJobs(integrations),
    retention: deriveRetention(entities, i.caps),
    environment: deriveEnvironment(i.selection.target, i.caps),
    trace: [
      ...invariants.map((v) => ({ kind: 'invariant' as const, id: v.id, source: v.source })),
      ...invariants.map((v) => ({ kind: 'test' as const, id: v.testId, source: v.id })),
      ...ops.operations.map((o) => ({ kind: 'operation' as const, id: o.id, source: o.source })),
    ],
    issues: [...issues, ...ops.issues],
    validation: [],
    unresolved: [],
    draftRef: null,
    grants: permitted.grants,
    currency: hasMoney ? detectCurrency(i.spec) : null,
  };
}

function collect<T>(
  lines: string[],
  parse: (line: string, n: number) => { items: T[]; issues: string[] },
  issues: string[],
): T[] {
  return lines.flatMap((l, n) => {
    const r = parse(l, n);
    issues.push(...r.issues);
    return r.items;
  });
}

/** A `status` enum with no drafted machine still gets its states (transitions are reviewed in B2). */
function missingStateMachines(entities: ContractEntity[], have: StateMachine[]): StateMachine[] {
  return entities.flatMap((e) =>
    e.fields
      .filter((f) => f.type === 'enum' && /status|state/i.test(f.name))
      .filter((f) => !have.some((m) => m.entity === e.name && m.field === f.column))
      .map((f) => ({
        entity: e.name,
        field: f.column,
        states: f.enumValues ?? [],
        transitions: [],
      }))
      .filter((m) => m.states.length > 0),
  );
}

/** Spec rules with no invariant (should be empty: compileContract adds one per missed rule). */
export function untracedRules(
  contract: Pick<BackendContractContent, 'invariants'>,
  spec: BuildSpecContent,
): string[] {
  const covered = new Set(contract.invariants.map((v) => v.source));
  return spec.rules.map((r) => r.id).filter((id) => !covered.has(id));
}
