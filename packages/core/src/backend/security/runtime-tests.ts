import type { BackendContractContent } from '@go-ship/schemas';
import { camel } from '../names';
import { runtimeContract } from '../stacks/typescript/runtime-contract';
import type { PlannedCase } from './cases';

/*
 * C2-D: the generated TypeScript / Laravel tests that check a security case, named as the test
 * runner reports them (`<operation> > <test>`; Pest prefixes "it "). Only tests whose own
 * assertions decide the case are listed; a case no generated test decides gets a reason (it is
 * reported unsupported on that stack, never counted as verified).
 */

type C = BackendContractContent;
type Rt = ReturnType<typeof runtimeContract>;
type RtOp = Rt['operations'][number];

export const NO_DB =
  'own-server stacks expose no database functions or tables to callers; the API is the only way in';
/** No generated route uses the rule (read-back or structural rule, or every operation held). */
export const NO_ROUTE =
  'no generated route uses this rule on this stack; callers can reach it only through the API, so it cannot be reached';
export const NO_TEST = 'no generated test of this stack decides this case';
export const TODO_RULE = 'needs its business rule before its create tests run (they are todos)';

/** Required columns a create (or its lines) does not fill: its test is a todo until the rule is written. */
function unfilled(rt: Rt, op: RtOp) {
  const missing = (entity: string, inputs: { column: string }[], linked: string[]) => {
    const e = rt.entities[entity]!;
    const filled = new Set([...inputs.map((i) => i.column), ...linked]);
    return e.columns.filter(
      (x) =>
        !x.nullable &&
        !x.derived &&
        !x.snapshotOf &&
        x.column !== 'id' &&
        x.column !== e.ownerColumn &&
        !filled.has(x.column) &&
        x.type !== 'bool' &&
        !(x.type === 'enum' && x.enumValues?.length),
    );
  };
  return [
    ...missing(
      op.entity,
      op.inputs,
      op.nested.filter((n) => n.link === 'parent').map((n) => n.column),
    ),
    ...op.nested.flatMap((n) => missing(n.entity, n.inputs, n.link === 'child' ? [n.column] : [])),
  ];
}

/** The runtime test names (without the runner's prefix) that decide one case, or a reason. */
export function runtimeTests(c: C, k: PlannedCase): string[] | string {
  const rt = runtimeContract(c);
  if (k.kind === 'held') return [`${k.operation} is held: no route serves it (404)`];
  if (k.kind.startsWith('fn-') || k.kind === 'direct-table' || k.kind === 'direct-rpc')
    return NO_DB;
  const op = rt.operations.find((o) => o.id === k.operation);
  if (!op) return NO_ROUTE;
  const e = rt.entities[op.entity]!;
  const staffOnly = op.roles.length > 0 && op.roles.every((r) => rt.roles[r] === 'granted');
  const owned = e.owner === 'self' || e.owner === 'relation';
  const directTenant =
    !!e.tenantColumn &&
    !!e.tenantSql?.startsWith(`"${e.table}"."${e.tenantColumn}" in (select tenant_id`);
  const todo = op.kind === 'create' && unfilled(rt, op).length > 0;
  const named = (...names: (string | false)[]) => {
    const list = names.filter((x): x is string => !!x).map((x) => `${op.id} > ${x}`);
    return list.length ? list : NO_TEST;
  };
  if (todo) return `${op.id} ${TODO_RULE}`;
  switch (k.kind) {
    case 'allowed':
      if (op.kind === 'create') return named('creates a row for an allowed caller (201)');
      if (op.kind === 'list')
        return named(
          op.exposure === 'public' && 'lets guests browse (200)',
          owned && !staffOnly && "a user never sees another user's rows",
        );
      if (op.kind === 'update' && owned && !staffOnly)
        return named('updates only your own rows (others get 404)');
      if (op.kind === 'transition' && staffOnly)
        return named('lets staff make the move, and refuses others (403)');
      return named();
    case 'signed-out':
      return named(op.exposure === 'authenticated' && 'refuses guests (401)');
    case 'no-role':
      if (op.kind === 'create' && staffOnly) return named('refuses users without the role (403)');
      if (op.kind === 'transition' && staffOnly)
        return named('lets staff make the move, and refuses others (403)');
      return named();
    case 'other-owner':
      if (staffOnly) return named();
      if (op.kind === 'list' && owned) return named("a user never sees another user's rows");
      if (op.kind === 'update' && owned)
        return named('updates only your own rows (others get 404)');
      if (op.kind === 'create' && e.owner === 'relation')
        return named("cannot add to another user's record (403)");
      if (op.kind === 'transition') return named('refuses moves by someone who may not make them');
      return named();
    case 'other-tenant':
      return named(
        directTenant &&
          (op.kind === 'list' || op.kind === 'update') &&
          "another shop's user never sees or changes its rows",
      );
    case 'server-field': {
      const col = e.columns.find(
        (x) => x.serverOnly && x.column !== 'id' && !op.inputs.some((i) => i.column === x.column),
      );
      return named(
        op.kind === 'create' && !!col && `refuses fields only the server sets (${col.name})`,
      );
    }
    case 'invalid-link': {
      const key = [...op.inputs, ...op.nested.flatMap((n) => n.inputs)].find(
        (i) => i.column === k.link?.column,
      )?.key;
      return named(
        op.kind === 'create' &&
          !!key &&
          `refuses links to ${k.link!.target} rows the caller may not see (${key ?? camel(k.link!.column)})`,
      );
    }
    default:
      return named();
  }
}
