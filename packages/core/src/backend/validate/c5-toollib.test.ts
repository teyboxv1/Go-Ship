import { ContractDraftAiCallSchema, type SpecRule } from '@go-ship/schemas';
import { backendContent, findToolProfile } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import toollib from '../__fixtures__/v1/toollib-draft.json';
import { allowsGuestCheckout } from '../../prompt/conflicts';
import { capabilityProfile } from '../capabilities';
import { compileContract } from '../contract';
import { buildBackendPack } from '../pack';
import { widerThanVisibility } from '../rules/unenforced';
import { visibilityRules } from '../rules/visibility';
import { bp } from '../test-fixture-helpers';
import { validateContract } from '.';

/*
 * V1 (C5 closure): the Tool Library's real draft (stored revision 9), compiled offline. Each case
 * is a gap the app built from its export hit.
 */

const spec = toollib.spec as Parameters<typeof compileContract>[0]['spec'];
const c = validateContract(
  compileContract({
    spec,
    caps: capabilityProfile(bp(toollib.summary, toollib.features), spec, null),
    selection: { target: 'typescript', reasons: [], blocked: [] },
    guestAllowed: allowsGuestCheckout(bp(toollib.summary, toollib.features)),
    draft: ContractDraftAiCallSchema.parse(toollib.draft),
  }),
);
const grant = (role: string, entity: string, action: string, scope: string) =>
  c.grants.filter(
    (g) =>
      (g.principal.kind === 'role' ? g.principal.role : g.principal.kind) === role &&
      g.entity === entity &&
      g.action === action &&
      g.scope.kind === scope,
  );
const names = (g: { fields: { kind: string; fields?: { field: string }[] } }) =>
  g.fields.kind === 'list' ? g.fields.fields!.map((f) => f.field) : g.fields.kind;

describe('B2/B3: read fields and write fields are separate', () => {
  it('the owner reads the whole booking and changes only its status', () => {
    expect(grant('Tool owner', 'Booking', 'read', 'own').map(names)).toEqual(['all-allowed']);
    expect(grant('Tool owner', 'Booking', 'update', 'own').map(names)).toEqual([['status']]);
  });

  it('a recipient reads the notification and changes only `read`', () => {
    expect(grant('signed-in', 'Notification', 'read', 'own').map(names)).toEqual(['all-allowed']);
    expect(grant('signed-in', 'Notification', 'update', 'own').map(names)).toEqual([['read']]);
  });

  it('the wider read is proposed for the owner, never confirmed by the compiler', () => {
    for (const g of grant('Tool owner', 'Booking', 'read', 'own'))
      expect(g.status).not.toBe('confirmed');
  });
});

describe('availability: a dates-only read of other bookings is proposed', () => {
  it.each(['Borrower', 'Tool owner'])('%s may be offered start and end dates only', (role) => {
    const [g] = grant(role, 'Booking', 'read', 'all').filter((x) => x.source.kind === 'draft');
    expect(g && names(g)).toEqual(['startDate', 'endDate']);
    expect(g!.status).toBe('proposed');
    expect(JSON.stringify(g!.where)).toContain('approved');
  });
});

describe('booking dates and times', () => {
  const booking = c.entities.find((e) => e.name === 'Booking')!;

  it('inclusive dates allow a same-day booking', () => {
    expect(booking.checks.find((x) => x.kind === 'compare')?.op).toBe('<=');
  });

  it('a time recorded by a later step is empty at request time', () => {
    for (const f of ['decided_at', 'picked_up_at', 'returned_at'])
      expect(booking.fields.find((x) => x.column === f)?.nullable).toBe(true);
  });
});

describe('B23: every requirement of the confirmed spec reaches the coding agent', () => {
  const pack = buildBackendPack({
    contract: c,
    content: backendContent,
    tool: findToolProfile('claude-code')!,
    projectName: 'Tool Library',
    revision: 1,
    specRules: spec.rules as SpecRule[],
  });
  const doc = pack.files.find((f) => f.path === 'goship/REQUIREMENTS.md')?.content ?? '';

  it('lists each edge case, self-borrowing included, with the Go Ship rules', () => {
    expect(doc).toContain("Owner viewing own tool sees 'This is your tool' and no request form");
    expect(doc).toMatch(/## R3\. [^\n]+\n(?:- [^\n]+\n)+- Go Ship rules: INV-\d/);
  });

  it('a backend phase sends the agent to it', () => {
    expect(pack.phases.map((p) => p.markdown).join('\n')).toContain('goship/REQUIREMENTS.md');
  });
});

describe('a dates-only read the owner allows does not break "only the parties see a booking"', () => {
  const read = (fields: string[]) => ({
    entity: 'Booking',
    action: 'read' as const,
    role: 'Borrower',
    condition: 'all' as const,
    where: [{ column: 'status', value: 'approved' }],
    fields,
  });
  const wider = (fields: string[]) =>
    widerThanVisibility([read(fields)], visibilityRules(c), c.entities).map((v) => v.statement);

  it('start and end dates only: allowed', () => {
    expect(wider(['start_date', 'end_date'])).toEqual([]);
  });

  it('who booked, or every field: still held for the rule', () => {
    expect(wider(['start_date', 'borrower_id'])).not.toEqual([]);
    expect(wider(['start_date', 'message', 'tool_id'])).not.toEqual([]);
    expect(
      widerThanVisibility([{ ...read([]), fields: undefined }], visibilityRules(c), c.entities),
    ).not.toEqual([]);
  });
});
