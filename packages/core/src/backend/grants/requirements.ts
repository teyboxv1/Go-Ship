import type {
  BackendContractContent,
  ContractEntity,
  FieldRef,
  Operation,
  Principal,
  Requirement,
} from '@go-ship/schemas';
import { shownBy, writeAction } from '../access/needs';
import { secondaryMoves } from '../transport';
import { fieldOfInput, fieldRef } from './fields';

/*
 * What an operation needs from grants (C2 checkpoint B, `op-grant`), from its structure only:
 * every caller it names, every table it reads or writes, and every field it writes, including
 * nested rows and a status it moves on another table (a secondary write). A public query is also
 * run by signed-out visitors. Never from an operation's or a role's name.
 */

type C = Pick<BackendContractContent, 'entities' | 'stateMachines'>;

const callersOf = (op: Operation): Principal[] => [
  ...op.roles.map((role): Principal => ({ kind: 'role', role })),
  ...(op.kind === 'query' && op.exposure === 'public' ? [{ kind: 'anonymous' } as const] : []),
];

const inputs = (e: ContractEntity | undefined, names: string[]): FieldRef[] =>
  e
    ? names
        .map((n) => fieldOfInput(e, n))
        .filter((f) => !!f)
        .map((f) => fieldRef(e, f!))
    : [];

/** The status field(s) of `entity` this operation moves. */
function moved(c: C, op: Operation, entity: string): FieldRef[] {
  const e = c.entities.find((x) => x.name === entity);
  return c.stateMachines
    .filter((m) => m.entity === entity && m.transitions.some((t) => t.operation === op.id))
    .map((m) => e?.fields.find((f) => f.name === m.field || f.column === m.field))
    .filter((f) => !!f)
    .map((f) => fieldRef(e!, f!));
}

type Need = Omit<Requirement, 'caller'>;

function needsOf(c: C, op: Operation): Need[] {
  if (op.kind === 'query') {
    const direct = new Set(op.entities);
    return [
      ...op.entities.map((entity): Need => ({
        entity,
        action: 'read',
        fields: [],
        kind: 'read',
        optional: false,
      })),
      ...[...new Set(op.entities.flatMap((n) => shownBy(c, n)))]
        .filter((n) => !direct.has(n))
        .map((entity): Need => ({
          entity,
          action: 'read',
          fields: [],
          kind: 'shown',
          optional: true,
        })),
    ];
  }
  const target = c.entities.find((x) => x.name === op.target.entity);
  const primary: Need = {
    entity: op.target.entity,
    action: writeAction(op),
    fields: [...inputs(target, op.input), ...moved(c, op, op.target.entity)],
    kind: 'primary',
    optional: false,
  };
  const nested = op.nested.map((n): Need => ({
    entity: n.entity,
    action: 'create',
    fields: inputs(
      c.entities.find((x) => x.name === n.entity),
      n.input,
    ),
    kind: 'nested',
    optional: false,
  }));
  const secondary = secondaryMoves(c, op).map((m): Need => ({
    entity: m.entity,
    action: 'update',
    fields: moved(c, op, m.entity),
    kind: 'secondary',
    optional: false,
  }));
  return [primary, ...nested, ...secondary];
}

/** Every requirement of `op`, one per caller. Internal jobs run as the server and need none. */
export function operationRequirements(c: C, op: Operation): Requirement[] {
  if (op.exposure === 'internal') return [];
  const needs = needsOf(c, op);
  return callersOf(op).flatMap((caller) => needs.map((n) => ({ caller, ...n })));
}
