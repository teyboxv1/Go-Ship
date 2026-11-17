import type { ToolProfile } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../prompt/conflicts';
import { capabilityProfile } from './capabilities';
import { compileContract, untracedRules } from './contract';
import { fieldFromSpec } from './field-types';
import { tableName } from './names';
import { selectTarget } from './select-target';
import { SAMPLES, barber, marketplace, perfume, travel, type Sample } from './test-fixtures';

const tool = (id: string, targets: ('supabase' | 'typescript' | 'builtin')[]): ToolProfile => ({
  id,
  name: id,
  kind: 'cli-agent',
  bestFor: [],
  expertise: [],
  ownsCode: true,
  preferredStack: '',
  promptStyle: { phased: true, maxChars: 20000, notes: [] },
  backend: {
    targets,
    migrations: true,
    serverFunctions: true,
    runsTests: true,
    notes: [],
    verifiedAt: '2026-11-16',
  },
});
const lovable = tool('lovable', ['supabase']);
const claude = tool('claude-code', ['supabase', 'typescript']);
const base44 = tool('base44', ['builtin']);

function compile(s: Sample, t: ToolProfile = lovable) {
  const caps = capabilityProfile(s.blueprint, s.spec, null);
  const selection = selectTarget(caps, t, null);
  return compileContract({
    spec: s.spec,
    caps,
    selection,
    guestAllowed: allowsGuestCheckout(s.blueprint),
    draft: s.draft,
  });
}

describe('field types', () => {
  const f = (type: string, name = 'x', notes = '') =>
    fieldFromSpec({ name, type, notes }, ['Room', 'Tag']);
  it('maps spec types to typed columns', () => {
    expect(f('number', 'price').type).toBe('money');
    expect(f('number', 'guests').type).toBe('int');
    expect(f('number', 'rating').type).toBe('numeric');
    expect(f('enum(Pending | Confirmed)', 'status')).toMatchObject({
      type: 'enum',
      enumValues: ['pending', 'confirmed'],
      serverOnly: true,
    });
    expect(f('Room id', 'room')).toMatchObject({ type: 'ref', ref: 'Room', column: 'room_id' });
    expect(f('list of Tag', 'tags')).toMatchObject({ type: 'ref', ref: 'Tag' });
    expect(f('list of string', 'amenities').type).toBe('jsonb');
    expect(f('date time', 'startsAt').type).toBe('timestamptz');
    expect(f('string', 'email').pii).toBe(true);
  });
  it('names tables snake_case plural', () => {
    expect(tableName('OrderItem')).toBe('order_items');
    expect(tableName('Category')).toBe('categories');
  });
});

describe('capability profile', () => {
  it('scores each sample on the dimensions that matter, not table counts', () => {
    const lv = (s: Sample) => capabilityProfile(s.blueprint, s.spec, null);
    expect(lv(barber).concurrency.level).toBe('high');
    expect(lv(barber).money.level).toBe('none');
    expect(lv(travel).money.level).toBe('high');
    expect(lv(travel).concurrency.level).toBe('high');
    expect(lv(perfume).concurrency.level).toBe('high');
    expect(lv(marketplace).ownership.level).toBe('high');
    expect(lv(marketplace).files.level).not.toBe('none');
  });
  it('keeps evidence for every non-none level', () => {
    for (const s of SAMPLES)
      for (const c of Object.values(capabilityProfile(s.blueprint, s.spec, null)))
        if (c.level !== 'none') expect(c.evidence.length).toBeGreaterThan(0);
  });
});

describe('target selection', () => {
  const caps = capabilityProfile(travel.blueprint, travel.spec, null);
  it('uses Supabase when it can enforce everything', () => {
    expect(selectTarget(caps, lovable, null)).toMatchObject({ target: 'supabase', blocked: [] });
  });
  it('reports what a built-in database cannot guarantee instead of dropping it', () => {
    const s = selectTarget(caps, base44, null);
    expect(s.target).toBe('builtin');
    expect(s.blocked.map((b) => b.capability)).toEqual(['concurrency', 'money']);
  });
  it('honours a user request for an own API when the tool can host it', () => {
    const tech = {
      decisions: [{ area: 'backend', choice: 'Own API with Express', source: 'user' }],
    } as never;
    expect(selectTarget(caps, claude, tech).target).toBe('typescript');
    expect(selectTarget(caps, lovable, tech).target).toBe('supabase');
  });
  it('needs no backend for a static site', () => {
    const none = Object.fromEntries(
      Object.keys(caps).map((k) => [k, { level: 'none', evidence: [] }]),
    );
    expect(selectTarget(none as never, lovable, null).target).toBe('none');
  });
});

describe('compileContract', () => {
  it('traces every spec rule to an invariant on all four samples', () => {
    for (const s of SAMPLES) expect(untracedRules(compile(s), s.spec)).toEqual([]);
  });

  it('marks invariants it had to add for rules the draft missed', () => {
    const r2 = compile(barber).invariants.find((v) => v.source === 'R2')!;
    expect(r2).toMatchObject({ needsReview: true, status: 'planned' });
  });

  it('turns an overlap rule into a no-overlap constraint (with an end column) and a transactional RPC', () => {
    const c = compile(barber);
    const appt = c.entities.find((e) => e.name === 'Appointment')!;
    expect(appt.exclusions).toEqual([
      expect.objectContaining({
        resource: 'barber_id',
        start: 'starts_at',
        end: 'ends_at',
        ignoreStatuses: ['cancelled'],
      }),
    ]);
    expect(appt.fields.some((f) => f.column === 'ends_at')).toBe(true);
    expect(appt.checks).toContainEqual(
      expect.objectContaining({ kind: 'compare', column: 'starts_at', other: 'ends_at' }),
    );
    expect(c.operations.find((o) => o.id === 'createAppointment')).toMatchObject({
      transport: 'rpc',
      idempotent: true,
    });
    expect(c.operations.find((o) => o.id === 'listBarbers')).toMatchObject({
      transport: 'table',
      pagination: 'cursor',
    });
  });

  it('adds the owner column and owner-only policies', () => {
    const c = compile(barber);
    const appt = c.entities.find((e) => e.name === 'Appointment')!;
    expect(appt.owner).toEqual({ via: 'self', path: 'appointments.customer_id' });
    expect(appt.fields.find((x) => x.column === 'customer_id')).toMatchObject({ serverOnly: true });
    expect(c.policies).toContainEqual({
      entity: 'Appointment',
      action: 'read',
      role: 'Customer',
      condition: 'own',
    });
  });

  it('builds a junction table for many-to-many lists', () => {
    const j = compile(perfume).entities.find((e) => e.kind === 'junction')!;
    expect(j.table).toBe('perfume_tags');
    expect(j.uniques).toEqual([['perfume_id', 'tag_id']]);
  });

  it('owns child rows through the parent and reports unknown tables', () => {
    const c = compile(perfume);
    expect(c.entities.find((e) => e.name === 'OrderItem')!.owner.via).toBe('relation');
    expect(c.issues.join(' ')).toMatch(/createGhost/);
    expect(c.operations.map((o) => o.id)).not.toContain('createGhost');
  });

  it('keeps guest checkout and server-only payments for travel', () => {
    const c = compile(travel);
    expect(c.auth.guestAllowed).toBe(true);
    expect(c.operations.find((o) => o.id === 'createBooking')).toMatchObject({
      exposure: 'public',
      transport: 'rpc',
    });
    expect(c.operations.find((o) => o.id === 'handlePaymentWebhook')!.transport).toBe('edge');
    expect(c.integrations.find((i) => i.name === 'Payments')!.webhook!.signed).toBe(true);
    expect(c.environment.vars.find((v) => v.name === 'SUPABASE_SERVICE_ROLE_KEY')!.scope).toBe(
      'server',
    );
  });

  it('gives tenant-scoped access to staff in a marketplace', () => {
    const c = compile(marketplace);
    expect(c.entities.find((e) => e.name === 'Listing')!.owner.via).toBe('tenant');
    expect(c.policies).toContainEqual({
      entity: 'Listing',
      action: 'update',
      role: 'Seller',
      condition: 'tenant',
    });
    expect(c.stateMachines[0]!.transitions.map((t) => t.to)).toEqual(['live', 'sold']);
  });

  it('is deterministic', () => {
    for (const s of SAMPLES) expect(compile(s)).toEqual(compile(s));
  });
});

describe('lists of child rows', () => {
  it('turns Order.lines into a link on the line (1:N), owned through the order; tags stay M:N', () => {
    const s = {
      ...perfume,
      spec: {
        ...perfume.spec,
        entities: [
          ...perfume.spec.entities.filter((e) => e.name !== 'OrderItem'),
          {
            name: 'OrderLine',
            description: 'A line',
            fields: [{ name: 'quantity', type: 'number', notes: '' }],
            relations: [],
            sampleCount: 3,
            sampleExamples: [],
          },
        ].map((e) =>
          e.name === 'Order'
            ? {
                ...e,
                fields: [...e.fields, { name: 'lines', type: 'list of OrderLine', notes: '' }],
              }
            : e,
        ),
      },
      draft: { ...perfume.draft, ownership: ['Order: shopper'] },
    };
    const c = compile(s);
    const line = c.entities.find((e) => e.name === 'OrderLine')!;
    expect(line.fields.find((f) => f.column === 'order_id')).toMatchObject({
      type: 'ref',
      onDelete: 'cascade',
    });
    expect(line.owner.via).toBe('relation');
    expect(c.entities.map((e) => e.table)).not.toContain('order_order_lines');
    expect(c.entities.map((e) => e.table)).toContain('perfume_tags');
  });
});
