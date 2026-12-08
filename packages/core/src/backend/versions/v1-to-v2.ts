import type {
  BackendContractV1Content,
  BackendContractV2Content,
  ContractEntity,
  ContractEntityV1,
  FieldRef,
  Operation,
  UnresolvedDecision,
  ValidationFinding,
} from '@go-ship/schemas';
import { finding } from '../validate/finding';
import { ownerPathRefs, uniqueRefs } from './field-refs';
import { inferEffect } from './legacy-effect';

/*
 * v1 → v2, pure and without AI (fix plan C1). It only adds data with explicit provenance:
 * typed references where the v1 text resolves, effects marked by where they came from. What does
 * not resolve becomes an unresolved decision (closed by default), never a guess, and nothing is
 * dropped silently: the original text is quoted in the decision.
 */

type Draft = BackendContractV2Content['draftRef'];

interface Ctx {
  entities: ContractEntityV1[];
  unresolved: UnresolvedDecision[];
  findings: ValidationFinding[];
}

function entityV2(x: Ctx, e: ContractEntityV1): ContractEntity {
  const path = ownerPathRefs(x.entities, e);
  if (!path)
    x.unresolved.push({
      id: `owner:${e.name}`,
      subject: e.name,
      question: `Whose rows are these? The stored owner path "${e.owner.path}" does not match ${e.name}'s columns.`,
      default: 'closed',
    });
  const uniques: FieldRef[][] = [];
  for (const g of e.uniques) {
    const refs = uniqueRefs(e, g);
    if (refs) uniques.push(refs);
    else
      x.unresolved.push({
        id: `unique:${e.name}(${g.join(',')})`,
        subject: e.name,
        question: `Must (${g.join(', ')}) be unique on ${e.name}? Some of these columns do not exist.`,
        default: 'closed',
      });
  }
  return { ...e, owner: { via: e.owner.via, path: path ?? [] }, uniques };
}

function operationV2(
  x: Ctx,
  c: BackendContractV1Content,
  op: BackendContractV1Content['operations'][number],
): Operation {
  const r = inferEffect(c, op);
  if (r.source === 'legacy-inferred')
    x.findings.push(
      finding(
        11,
        'effect-legacy-inferred',
        'judgment',
        `${op.id}: effect "${r.effect}" was inferred from the operation's name (legacy rule), not declared. Confirm it.`,
        op.id,
      ),
    );
  else if (r.legacy !== r.effect)
    x.findings.push(
      finding(
        11,
        'effect-differs-from-legacy',
        'judgment',
        `${op.id}: its structure makes it "${r.effect}"; the b5.5 compiler treated it as "${r.legacy}".`,
        op.id,
      ),
    );
  const elsewhere = c.stateMachines.find(
    (m) => m.entity !== op.entities[0] && m.transitions.some((t) => t.operation === op.id),
  );
  if (elsewhere)
    x.findings.push(
      finding(
        11,
        'effect-other-table',
        'judgment',
        `${op.id} moves ${elsewhere.entity}.${elsewhere.field} but writes ${op.entities[0]}: check its effect.`,
        op.id,
      ),
    );
  return {
    ...op,
    effect: r.effect,
    effectSource: r.source,
    target: { entity: op.entities[0]! },
    preconditions: [],
  };
}

export function upgradeV1ToV2(
  v1: BackendContractV1Content,
  draftRef: Draft = null,
): BackendContractV2Content {
  const x: Ctx = { entities: v1.entities, unresolved: [], findings: [] };
  const entities = v1.entities.map((e) => entityV2(x, e));
  const operations = v1.operations.map((op) => operationV2(x, v1, op));
  return {
    ...v1,
    version: 2,
    entities,
    operations,
    invariants: v1.invariants.map((i) => ({ ...i })),
    unresolved: x.unresolved,
    upgradedFrom: { version: 1, compilerVersion: v1.compilerVersion },
    draftRef,
    validation: [...v1.validation, ...x.findings],
  };
}
