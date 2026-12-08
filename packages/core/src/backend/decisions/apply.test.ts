import { describe, expect, it } from 'vitest';
import { DomainError } from '../../shared/result';
import { compileSample } from '../test-compile';
import { barber } from '../test-fixtures';
import { applyDecisions } from './apply';
import { chainOf, decide, OWNER, refOf, viewOf } from './test-decide';
import { decisionViews, operationStates } from './view';

/*
 * C2-E confirmation integrity: a decision is applied only to the exact meaning, context and
 * revision the person was shown; the status and provenance are made on the server.
 */

const b = compileSample(barber);
const chain = chainOf(b);
const APPT_STATUS = 'G-50be84c7'; // Barber may change every Appointment's status (broad).
const BOOK = 'G-a31565f0'; // Customer may add own Appointments (makes the Customer role required).
const YES = { choice: 'confirm' as const, acknowledgeBroad: true, acknowledgeRole: true };

const codeOf = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    if (e instanceof DomainError) return e.code;
    throw e;
  }
  return 'NO ERROR';
};
const submit =
  (decisions: Parameters<typeof applyDecisions>[2]['decisions'], revision = 1) =>
  () =>
    applyDecisions(chain.latest, [], { projectId: 'p', revision, decisions }, OWNER);
const ref = (g: string) => refOf(viewOf(b, g));

describe('applyDecisions integrity', () => {
  it('starts with nothing confirmed: AI and containment proposals are questions', () => {
    expect(decisionViews(b).every((d) => d.state === 'needs-decision')).toBe(true);
  });

  it('rejects a stale revision with CONFLICT', () => {
    expect(codeOf(submit([{ ...ref(APPT_STATUS), ...YES }], 0))).toBe('CONFLICT');
  });

  it('rejects a tampered meaning hash, a changed context and an unknown permission', () => {
    const r = ref(APPT_STATUS);
    expect(codeOf(submit([{ ...r, semantics: '0'.repeat(16), ...YES }]))).toBe('VALIDATION');
    expect(codeOf(submit([{ ...r, context: '0'.repeat(16), ...YES }]))).toBe('VALIDATION');
    expect(codeOf(submit([{ ...r, grant: 'G-00000000', ...YES }]))).toBe('VALIDATION');
  });

  it('rejects the same permission twice in one submission', () => {
    const d = { ...ref(APPT_STATUS), ...YES };
    expect(codeOf(submit([d, d]))).toBe('VALIDATION');
  });

  it('requires reading the warning for broad access and for a newly required role', () => {
    expect(codeOf(submit([{ ...ref(APPT_STATUS), choice: 'confirm' }]))).toBe('VALIDATION');
    const role = { ...ref(BOOK), choice: 'confirm' as const, acknowledgeBroad: true };
    expect(codeOf(submit([role]))).toBe('VALIDATION');
    expect(viewOf(b, BOOK).roleNewlyRequired).toBe(true);
  });

  it('records the server-made confirmation and the decision log; earlier revisions untouched', () => {
    const frozen = structuredClone(chain.latest);
    const next = decide(chain, [APPT_STATUS, YES]);
    expect(chain.latest).toEqual(frozen);
    const g = next.latest.grants.find((x) => x.id === APPT_STATUS)!;
    expect(g.status).toBe('confirmed');
    expect(g.confirmation).toMatchObject({ revision: 2, by: 'user:owner', choice: 'yes' });
    expect(next.latest.decisionLog).toEqual([
      expect.objectContaining({ revision: 2, basedOn: 1, grant: APPT_STATUS, channel: 'web' }),
    ]);
    expect(viewOf(next.latest, APPT_STATUS).state).toBe('confirmed');
  });

  it('treats a duplicate confirmation as a no-op (no new revision)', () => {
    const once = decide(chain, [APPT_STATUS, YES]);
    const twice = decide(once, [APPT_STATUS, YES]);
    expect(twice).toBe(once);
  });

  it('narrows to a strict subset only, recording the original as denied', () => {
    const v = viewOf(b, BOOK);
    const bad = (fields: string[]) =>
      codeOf(submit([{ ...refOf(v), choice: 'narrow', fields, acknowledgeRole: true }]));
    expect(bad(v.narrowable)).toBe('VALIDATION');
    expect(bad([])).toBe('VALIDATION');
    expect(bad(['notAField'])).toBe('VALIDATION');
    const out = decide(chain, [BOOK, { ...YES, choice: 'narrow', fields: ['barber', 'startsAt'] }]);
    const states = decisionViews(out.latest);
    expect(states.find((d) => d.grant === BOOK)?.state).toBe('denied');
    const narrow = states.find((d) => d.confirmation?.choice === 'narrowed')!;
    expect(narrow.fields).toEqual(['barber', 'startsAt']);
    expect(narrow.state).toBe('confirmed');
  });

  it('holds an operation whose only permission was answered "nobody"', () => {
    const out = decide(chain, [BOOK, { choice: 'deny' }]);
    expect(operationStates(out.latest).get('createAppointment')?.state).toBe('held');
    expect(
      out.latest.validation.some(
        (f) => f.subject === 'createAppointment' && f.code === 'grant-denied',
      ),
    ).toBe(true);
  });

  it('revoking the last grant keeps the operation held, never back to C0 access', () => {
    expect(operationStates(b).get('createAppointment')?.state).toBe('default');
    const on = decide(chain, [BOOK, YES]);
    expect(operationStates(on.latest).get('createAppointment')?.state).toBe('granted');
    const off = decide(on, [BOOK, { choice: 'revoke' }]);
    expect(viewOf(off.latest, BOOK).state).toBe('needs-decision');
    expect(operationStates(off.latest).get('createAppointment')?.state).toBe('held');
    expect(off.latest.grantActivated).toContain('createAppointment');
    expect(off.latest.decisionLog?.map((r) => r.choice)).toEqual(['confirm', 'revoke']);
  });

  it('cannot undo a permission that has no decision', () => {
    expect(codeOf(submit([{ ...ref(BOOK), choice: 'revoke' }]))).toBe('VALIDATION');
  });
});

describe('undoing a decision on an AI-drafted permission', () => {
  it('asks the drafted question again instead of losing it', () => {
    const appt = b.grants.find((g) => g.id === BOOK)!;
    const drafted = {
      ...appt,
      source: { kind: 'draft' as const, ref: 'draft' },
      status: 'proposed' as const,
    };
    const start = chainOf({ ...b, grants: [drafted, ...b.grants.filter((g) => g.id !== BOOK)] });
    expect(viewOf(start.latest, BOOK).source).toBe('draft');
    const on = decide(start, [BOOK, YES]);
    expect(viewOf(on.latest, BOOK).state).toBe('confirmed');
    const off = decide(on, [BOOK, { choice: 'revoke' }]);
    expect(viewOf(off.latest, BOOK)).toMatchObject({ state: 'needs-decision', source: 'draft' });
  });
});
