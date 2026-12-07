import type { BackendContractContent, Operation, SecurityCaseKind } from '@go-ship/schemas';
import { grantedRole } from '../access/roles';
import { tenantPath } from '../access/tenant-path';
import { compileRpcs } from '../compile/rpc';
import { operationBlocks, withoutHeld } from '../validate/holds';
import { hiddenTarget, type PlannedCase } from './cases';
import { functionRefs } from './function-refs';
import { admits, type Caller, type RowKind } from './oracle';

/*
 * C2-D T-SEC-4: every generated database function, called directly with real Postgres
 * identities (a function's API route being protected proves nothing about the function): its
 * SECURITY DEFINER settings and EXECUTE grants, then anonymous, role-less, wrong-owner,
 * wrong-shop and forged-identity calls, fields it does not take, and refused state moves.
 * Plus one case per held operation: nothing may serve it.
 */

type C = BackendContractContent;

const ACTION = {
  create: 'create',
  update: 'update',
  transition: 'update',
  delete: 'delete',
} as const;

function fnCase(
  c: C,
  op: Operation,
  fn: string,
  kind: SecurityCaseKind,
  caller: Caller,
  row: RowKind,
  probe: string,
  expect?: 'allow' | 'deny',
): PlannedCase {
  const action = ACTION[op.effect as keyof typeof ACTION] ?? 'read';
  return {
    id: `fn:${fn}/${kind}`,
    kind,
    grant: null,
    meaning: null,
    operation: op.id,
    entity: op.entities[0] ?? '',
    action: 'execute',
    scope: op.roles.join(', ') || 'signed-in',
    fields: op.input,
    expect: expect ?? (admits(c, op.entities[0] ?? '', action, caller, row) ? 'allow' : 'deny'),
    probe,
    caller,
    row,
  };
}

/** T-SEC-4 cases of one compiled database function. */
function functionCases(c: C, op: Operation, fn: string): PlannedCase[] {
  const e = c.entities.find((x) => x.name === op.entities[0]);
  if (!e || op.effect === 'read') return [];
  const guests = op.exposure === 'public' && c.auth.guestAllowed;
  const allowed = fnCase(
    c,
    op,
    fn,
    'fn-allowed',
    'holder',
    'base',
    'called by a caller it serves, on a row in scope',
  );
  const out = [
    allowed,
    fnCase(
      c,
      op,
      fn,
      'fn-definer',
      'guest',
      'base',
      'SECURITY DEFINER, empty search_path, EXECUTE only for the API roles that call it',
      'deny',
    ),
    fnCase(
      c,
      op,
      fn,
      'fn-anonymous',
      'guest',
      'base',
      'called by a signed-out visitor',
      guests ? 'allow' : 'deny',
    ),
  ];
  if (op.roles.length && op.roles.every((r) => grantedRole(c, r)))
    out.push(
      fnCase(
        c,
        op,
        fn,
        'fn-no-role',
        'norole',
        'base',
        'called by a signed-in user without the role',
        'deny',
      ),
    );
  if (op.effect !== 'create' && (e.owner.via === 'self' || e.owner.via === 'relation'))
    out.push(fnCase(c, op, fn, 'fn-wrong-owner', 'holder', 'peer', "called on another user's row"));
  if (tenantPath(c, e).kind !== 'none' && tenantPath(c, e).kind !== 'ambiguous')
    out.push(
      fnCase(c, op, fn, 'fn-wrong-tenant', 'holder', 'outsider', "called on another shop's row"),
    );
  if (op.effect === 'create' && e.owner.via === 'self')
    out.push(
      fnCase(
        c,
        op,
        fn,
        'fn-forged-identity',
        'holder',
        'base',
        'a payload naming another user as the owner',
        'deny',
      ),
    );
  if (op.effect === 'create' || op.effect === 'update')
    out.push(
      fnCase(
        c,
        op,
        fn,
        'fn-unpermitted-field',
        'holder',
        'base',
        'a payload with a field the function does not take',
        'deny',
      ),
    );
  if (op.effect === 'transition')
    out.push(
      fnCase(
        c,
        op,
        fn,
        'fn-precondition',
        'holder',
        'base',
        'a move from a state it may not leave',
        'deny',
      ),
    );
  // A reference (on the row or its lines) to a row the caller may not read: an unpublished product.
  if (allowed.expect === 'allow' && (op.effect === 'create' || op.effect === 'update'))
    for (const r of functionRefs(c, op)) {
      const row = hiddenTarget(c, r.target);
      if (row)
        out.push({
          ...fnCase(
            c,
            op,
            fn,
            'fn-invalid-link',
            'holder',
            'base',
            `${r.entity}.${r.column} naming a ${r.target} the caller may not read`,
            'deny',
          ),
          id: `fn:${fn}/fn-invalid-link/${r.entity}.${r.column}`,
          link: { column: r.column, target: r.target, row },
        });
    }
  return out;
}

/** Every database function's cases (Supabase), and one per held operation (every stack). */
export function functionAndHeldCases(c: C): PlannedCase[] {
  // The functions the migration creates: held operations have none.
  const fns = compileRpcs(withoutHeld(c)).filter((r) => r.kind !== 'totals');
  const byId = new Map(c.operations.map((o) => [o.id, o]));
  const held = operationBlocks(c);
  return [
    ...fns.flatMap((r) =>
      byId.has(r.operation) ? functionCases(c, byId.get(r.operation)!, r.name) : [],
    ),
    ...[...new Set(held.map((f) => f.subject))].sort().map((id): PlannedCase => {
      const op = byId.get(id)!;
      const action = ACTION[op.effect as keyof typeof ACTION] ?? 'read';
      // Who the operation served: its access must be gone unless another grant still gives it.
      const caller: Caller = op.exposure === 'public' ? 'guest' : 'holder';
      const why = held.find((f) => f.subject === id)!.code;
      return {
        ...fnCase(
          c,
          op,
          id,
          'held',
          caller,
          'base',
          `${id} is held (${why}): nothing may serve it`,
        ),
        id: `op:${id}/held`,
        action,
        expect: admits(c, op.entities[0] ?? '', action, caller, 'base') ? 'allow' : 'deny',
      };
    }),
  ];
}
