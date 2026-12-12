import type { BackendContractContent, ContractTarget } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { operationNeeds } from './access/needs';
import { adapterMap } from './api/adapter-map';
import { compileOpenApi } from './api/openapi';
import { opRoute } from './api/routes';
import { capabilityProfile } from './capabilities';
import { compileRpcs } from './compile';
import { compileContract } from './contract';
import { SUPABASE } from './test-fixture-helpers';
import { workshop as s } from './test-fixtures-effects';
import { serverReasons } from './transport';
import { heldOperations, validateContract, withoutHeld } from './validate';

/*
 * T-EFFECT-1 (C1 checkpoint B): every stage acts on the operation's declared effect — never on its
 * name. For each shape of operation: effect, target, transport, HTTP route, database function,
 * access needs, and whether it is held.
 */

const compiled = (target: ContractTarget = 'supabase'): BackendContractContent =>
  validateContract(
    compileContract({
      spec: s.spec,
      caps: capabilityProfile(s.blueprint, s.spec, null),
      selection: { ...SUPABASE, target },
      guestAllowed: false,
      draft: s.draft,
    }),
  );

const c = compiled();
const held = heldOperations(c);
const opOf = (id: string) => c.operations.find((o) => o.id === id)!;
const needs = (id: string) =>
  [
    ...new Set(
      operationNeeds(c)
        .filter((n) => n.op.id === id)
        .map((n) => `${n.action} ${n.entity}`),
    ),
  ].sort();
const rpc = (id: string) => compileRpcs(c).find((r) => r.operation === id);
/** The adapters a pack ships (held operations are left out, C0). */
const adapter = (id: string) => adapterMap(withoutHeld(c)).find((a) => a.operation === id)?.call;
const route = (id: string) => {
  const r = opRoute(c, opOf(id));
  return `${r.method} ${r.path} (${r.kind})`;
};

describe('T-EFFECT-1: explicit operation effects', () => {
  it('reads: effect read, a table query, GET list route, read needs only', () => {
    const o = opOf('listTasks');
    expect([o.effect, o.effectSource, o.target.entity, o.transport]).toEqual([
      'read',
      'declared',
      'Task',
      'table',
    ]);
    expect(route('listTasks')).toBe('GET /api/v1/list-tasks (list)');
    // The table its rows point at (Project) is an optional read need (never held on).
    expect(needs('listTasks')).toEqual(['read Project', 'read Task']);
    expect(held.has('listTasks')).toBe(false);
  });

  it('simple create: a direct insert with an insert need', () => {
    const o = opOf('createTask');
    expect([o.effect, o.target.entity, o.transport]).toEqual(['create', 'Task', 'table']);
    expect(serverReasons(c, o, false)).toEqual([]);
    expect(route('createTask')).toBe('POST /api/v1/create-task (create)');
    expect(adapter('createTask')).toContain(".from('tasks').insert(");
    expect(needs('createTask')).toContain('create Task');
    expect(held.has('createTask')).toBe(false);
  });

  it('simple delete: a direct delete with a delete need (never an update)', () => {
    const o = opOf('removeTask');
    expect([o.effect, o.target.entity, o.transport]).toEqual(['delete', 'Task', 'table']);
    expect(route('removeTask')).toBe('POST /api/v1/remove-task/:id (delete)');
    expect(adapter('removeTask')).toBe("supabase.from('tasks').delete().eq('id', id)");
    expect(needs('removeTask')).toEqual(['delete Task']);
    expect(held.has('removeTask')).toBe(false);
  });

  it('OpenAPI methods of direct table writes follow the effect', () => {
    const paths = (
      compileOpenApi(c, 'Workshop') as { paths: Record<string, Record<string, unknown>> }
    ).paths;
    expect(Object.keys(paths['/rest/v1/tasks'] ?? {}).sort()).toEqual([
      'delete',
      'get',
      'patch',
      'post',
    ]); // patch: frobTask (update)
  });

  it('update with a critical precondition (a service rule names it): a guarded function', () => {
    const o = opOf('renameTask');
    expect([o.effect, o.transport]).toEqual(['update', 'rpc']);
    expect(serverReasons(c, o, false)).toEqual([
      `${c.invariants.find((v) => v.source === 'R3')!.id} (service) names it`,
    ]);
    expect(route('renameTask')).toBe('POST /api/v1/rename-task/:id (update)');
    expect(rpc('renameTask')!.sql).toMatch(/update public\."tasks" set/);
    expect(needs('renameTask')).toEqual(['update Task']);
  });

  it('transition: a status move along its own state machine, as a function', () => {
    const o = opOf('completeTask');
    expect([o.effect, o.transport]).toEqual(['transition', 'rpc']);
    expect(serverReasons(c, o, false)).toEqual(['its effect is transition']);
    expect(route('completeTask')).toBe('POST /api/v1/complete-task/:id (transition)');
    expect(rpc('completeTask')!.sql).toContain("'review'");
    expect(needs('completeTask')).toEqual(['update Task']);
    expect(held.has('completeTask')).toBe(false);
  });

  it('nested create in one transaction (multi-entity): a function that writes both tables', () => {
    const o = opOf('createInvoice');
    expect([o.effect, o.target.entity, o.transport]).toEqual(['create', 'Invoice', 'rpc']);
    expect(serverReasons(c, o, false)).toContain('it writes nested rows');
    const sql = rpc('createInvoice')!.sql;
    expect(sql).toMatch(/insert into public\."invoices"/);
    expect(sql).toMatch(/insert into public\."invoice_lines"/);
    expect(needs('createInvoice')).toEqual(
      expect.arrayContaining(['create Invoice', 'create InvoiceLine']),
    );
    expect(held.has('createInvoice')).toBe(false);
  });

  it('server-controlled field: a create that must set Invoice.total is never a direct insert', () => {
    const o = opOf('openInvoice');
    expect([o.effect, o.transport]).toEqual(['create', 'rpc']);
    expect(serverReasons(c, o, false)).toEqual(['the server must set total']);
    expect(adapter('openInvoice')).toContain("supabase.rpc('open_invoice'");
  });

  it('create with a secondary state change: represented, needs both writes, held', () => {
    const o = opOf('submitReview');
    expect([o.effect, o.target.entity]).toEqual(['create', 'Review']);
    expect(serverReasons(c, o, false)).toContain('it moves the status of another table');
    expect(needs('submitReview')).toEqual(expect.arrayContaining(['create Review', 'update Task']));
    expect(held.has('submitReview')).toBe(true);
    expect(
      c.validation.find((f) => f.code === 'effect-unsupported' && f.subject === 'submitReview')
        ?.message,
    ).toContain('also moves Task.status');
    expect(rpc('submitReview')).toBeUndefined(); // held: no function, no grant
    expect(adapter('submitReview')).toBeUndefined();
  });

  it('a link callers may not read: C0 still holds it, whatever its effect', () => {
    // C3-C1 (E1): taking a seat creates a SeatTaking; members may not read seats, so the link
    // to one cannot be checked and the operation stays held (never released by C3-C).
    const o = opOf('takeSeat');
    expect([o.effect, o.transport, o.idempotent]).toEqual(['create', 'rpc', true]);
    expect(held.has('takeSeat')).toBe(true);
    expect(
      c.validation.some((f) => f.code === 'linked-row-unreadable' && f.subject === 'takeSeat'),
    ).toBe(true);
    expect(rpc('takeSeat')).toBeUndefined();
  });

  it('an undeclared effect (a draft stored before checkpoint B) is legacy-inferred and shown for review', () => {
    const o = opOf('frobTask');
    expect([o.effect, o.effectSource]).toEqual(['update', 'legacy-inferred']);
    expect(c.validation.find((f) => f.subject === 'frobTask')).toMatchObject({
      code: 'effect-legacy-inferred',
      status: 'judgment',
    });
  });

  it('own-server stacks route by effect too (every write is a server handler)', () => {
    const ts = compiled('typescript');
    expect(ts.operations.every((o) => o.transport === 'http')).toBe(true);
    const r = (id: string) =>
      opRoute(
        ts,
        ts.operations.find((o) => o.id === id)!,
      );
    expect(r('removeTask')).toMatchObject({ kind: 'delete', path: '/api/v1/remove-task/:id' });
    expect(r('createTask').kind).toBe('create');
    expect(heldOperations(ts)).toEqual(held);
  });

  it('a delete that a service rule names is a guarded delete function (never an update)', () => {
    const draft = {
      ...s.draft,
      invariants: [
        ...s.draft.invariants,
        {
          rule: 'R3',
          statement: 'Only empty tasks',
          enforcement: 'service' as const,
          location: 'removeTask',
        },
      ],
    };
    const d = validateContract(
      compileContract({
        spec: s.spec,
        caps: capabilityProfile(s.blueprint, s.spec, null),
        selection: SUPABASE,
        guestAllowed: false,
        draft,
      }),
    );
    expect(d.operations.find((o) => o.id === 'removeTask')!.transport).toBe('rpc');
    const sql = compileRpcs(d).find((r) => r.operation === 'removeTask')!.sql;
    expect(sql).toContain('delete from public."tasks"');
    expect(sql).not.toMatch(/update public\."tasks"/);
  });

  it('a mismatched effect is held, never guessed', () => {
    const draft = {
      ...s.draft,
      operations: s.draft.operations.map((o) =>
        o.name === 'listTasks'
          ? { ...o, effect: 'create' as const }
          : o.name === 'renameTask'
            ? { ...o, effect: 'transition' as const }
            : o,
      ),
    };
    const bad = validateContract(
      compileContract({
        spec: s.spec,
        caps: capabilityProfile(s.blueprint, s.spec, null),
        selection: SUPABASE,
        guestAllowed: false,
        draft,
      }),
    );
    const holds = heldOperations(bad);
    expect(holds.has('listTasks')).toBe(true); // a query cannot create
    expect(holds.has('renameTask')).toBe(true); // a transition with no state machine move
  });
});
