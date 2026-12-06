import type { BackendContractContent, ContractTarget } from '@go-ship/schemas';
import { backendContent } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../prompt/conflicts';
import { capabilityProfile } from './capabilities';
import { runBackendCheck } from './check/run';
import { compileRpcs } from './compile';
import { schemaSql } from './compile/sql';
import { compileContract } from './contract';
import { fieldFromSpec } from './field-types';
import { selectControls } from './pack/controls';
import { phaseLines } from './pack/phase-lines';
import { op } from './test-fixture-helpers';
import { coffee, perfume, type Sample } from './test-fixtures';
import { validateContract } from './validate';

/* The backend fix plan after S5: phases 1–5 (owner types, sign-up rows, data model, stack words,
   totals, staff-only columns, stack reasons). */

const compiled = (s: Sample = perfume, target: ContractTarget = 'supabase') =>
  validateContract(
    compileContract({
      spec: s.spec,
      caps: capabilityProfile(s.blueprint, s.spec, null),
      selection: { target, reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
const field = (c: BackendContractContent, e: string, col: string) =>
  c.entities.find((x) => x.name === e)!.fields.find((x) => x.column === col)!;

describe('phase 1 — bugs that broke generated apps', () => {
  it('turns a text owner field into a uuid owner linked to the account (gap 28)', () => {
    const c = compiled();
    expect(field(c, 'Address', 'customer_id')).toMatchObject({ type: 'ref', ref: 'Customer' });
    expect(c.entities.find((e) => e.name === 'Address')!.owner).toEqual({
      via: 'self',
      path: [{ entity: 'Address', field: 'customerId' }],
    });
    expect(c.validation.map((v) => v.code)).not.toContain('owner-type');
  });

  it('creates the profile row on sign-up, with only optional columns besides id', () => {
    const c = compiled();
    const sql = schemaSql(c);
    expect(sql).toContain('create trigger "customers_from_signup" after insert on auth.users');
    const required = c.entities
      .find((e) => e.name === 'Customer')!
      .fields.filter((x) => x.column !== 'id' && !x.nullable);
    expect(required).toEqual([]);
  });

  it('keeps sometimes-set fields optional (gaps 22, 23)', () => {
    const one = (name: string, notes = '') => fieldFromSpec({ name, type: 'string', notes }, []);
    expect(one('mobile', 'unique if set').nullable).toBe(true);
    expect(one('targetId', 'category or product id').nullable).toBe(true);
    expect(one('name').nullable).toBe(false);
  });
});

describe('phase 2 — data model', () => {
  it('makes `<Entity>Id` text a foreign key, and list fields JSON (gaps 24, 25)', () => {
    const names = ['Category', 'Product'];
    expect(fieldFromSpec({ name: 'categoryId', type: 'string', notes: '' }, names)).toMatchObject({
      type: 'ref',
      ref: 'Category',
      column: 'category_id',
    });
    expect(fieldFromSpec({ name: 'images', type: 'string[]', notes: '' }, names).type).toBe(
      'jsonb',
    );
    expect(fieldFromSpec({ name: 'statusHistory', type: 'string', notes: '' }, names).type).toBe(
      'jsonb',
    );
  });

  it('adds the parent link a "belongs to" relation needs (gap 24)', () => {
    const s = structuredClone(coffee);
    const line = s.spec.entities.find((e) => e.name === 'OrderLine')!;
    s.spec.entities.find((e) => e.name === 'Order')!.fields = s.spec.entities
      .find((e) => e.name === 'Order')!
      .fields.filter((x) => x.name !== 'lines');
    line.relations = ['belongs to Order'];
    expect(compiled(s).entities.find((e) => e.name === 'OrderLine')!.fields[1]).toMatchObject({
      column: 'order_id',
      ref: 'Order',
    });
  });

  it('pages only long lists; every list of owned rows leads with the owner (gap 27, C0)', () => {
    const s = structuredClone(coffee);
    s.draft.operations.push(
      op('listLiveOffers', 'query', 'public', 'MenuItem', 'Customer'),
      op('listOrders', 'query', 'authenticated', 'Order', 'Manager'),
    );
    s.draft.queryPatterns = ['Order: filter status; by listOrders'];
    s.spec.roles.push({ name: 'Manager', description: 'staff', can: [], cannot: [] });
    const c = compiled(s);
    expect(c.operations.find((o) => o.id === 'listLiveOffers')!.pagination).toBe('none');
    expect(c.operations.find((o) => o.id === 'listOrders')!.pagination).toBe('cursor');
    // C0: Manager's list of everyone's orders is held, so owned rows are always listed by owner.
    expect(c.validation).toContainEqual(
      expect.objectContaining({ code: 'unresolved-permission', subject: 'listOrders' }),
    );
    expect(schemaSql(c)).toContain('"orders_customer_id_status_idx"');
  });
});

describe('phase 3 — each stack in its own words (gaps 32, 36)', () => {
  const SUPABASE_WORDS = /supabase test db|row-level security|edge function|anon key|pgTAP/i;

  for (const target of ['typescript', 'laravel'] as const)
    it(`${target}: controls, phase facts and fix prompts never speak Supabase`, () => {
      const c = compiled(perfume, target);
      const controls = selectControls(c, backendContent)
        .map((x) => `${x.rule} ${x.check}`)
        .join('\n');
      expect(controls).not.toMatch(SUPABASE_WORDS);
      expect(phaseLines(c, 'data', 48).join(' ')).not.toMatch(SUPABASE_WORDS);
      const check = runBackendCheck({
        id: 'b1',
        projectId: 'p',
        projectName: 'Perfume',
        toolName: 'Claude Code',
        contract: c,
        revision: 1,
        phases: [{ id: 'data', title: 'Data', summary: '', markdown: '# Data' }],
        shipped: [],
        testCount: 48,
        snapshot: { files: [], dependencies: {}, skipped: 0, truncated: false },
        phase: 1,
        testOutput: ' Test Files  1 failed (1)\n      Tests  1 failed | 47 passed (48)\n',
        now: 't',
      });
      expect(check.passed).toBe(false);
      expect(check.fixPrompt).not.toMatch(SUPABASE_WORDS);
    });
});

describe('phase 4 — totals and staff-only columns', () => {
  it('reads `sum …; count; group …` and compiles a Supabase totals function', () => {
    // A shopper's own totals (C0: the Admin's totals over every order are held until C2).
    const s = structuredClone(perfume);
    s.draft.operations = s.draft.operations.map((o) =>
      o.name === 'getSalesTotals' ? { ...o, roles: 'Shopper' } : o,
    );
    const c = compiled(s);
    expect(c.queryPatterns.find((p) => p.by === 'getSalesTotals')!.aggregate).toEqual({
      sum: ['total'],
      count: true,
      group: ['status'],
    });
    const fn = compileRpcs(c).find((r) => r.operation === 'getSalesTotals')!;
    expect(fn.sql).toContain('security invoker');
    expect(fn.sql).toContain('coalesce(sum("total"), 0) as "total_sum"');
  });

  it('marks cost prices staff-only and keeps them out of the browser read grant', () => {
    const c = compiled();
    expect(field(c, 'Perfume', 'cost_price').staffOnly).toBe(true);
    expect(schemaSql(c)).not.toMatch(/grant select on public\."perfumes" to anon/);
  });
});

describe('phase 5 — stack reasons count only what is built now (gap 19)', () => {
  it('ignores open questions and rules about later work', () => {
    const s = structuredClone(perfume);
    s.blueprint.openQuestions = [
      {
        id: 'q',
        text: 'Send SMS reminders and email newsletters?',
        source: 'inferred',
        status: 'open',
        priority: null,
      } as never,
    ];
    s.spec.rules.push({
      id: 'R9',
      feature: 'Email',
      given: 'later',
      when: 'an order ships (future)',
      then: 'send an email notification',
      edgeCases: [],
      source: 'user',
      screens: [],
    });
    const jobs = capabilityProfile(s.blueprint, s.spec, null).jobs.evidence.join(' ');
    expect(jobs).not.toMatch(/openQuestions|rule R9/);
  });
});
