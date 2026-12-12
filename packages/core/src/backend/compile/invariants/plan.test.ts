import { describe, expect, it } from 'vitest';
import { compileSample } from '../../test-compile';
import { barber, SAMPLES } from '../../test-fixtures';
import { workshop } from '../../test-fixtures-effects';
import { typedSample } from '../../test-fixtures-typed';
import { grove, review, UNFAMILIAR, workflow } from '../../test-fixtures-unfamiliar';
import { heldOperations } from '../../validate';
import { supabaseSql } from '..';
import { OWN_SERVER_IDENTITY, SUPABASE_IDENTITY } from '../identity';
import { invariantPlan, invariantRollbackSql, invariantsSql } from '.';
import { ident } from './names';

/* C3-B planner: which artifact enforces each typed database rule (no database here). */

const typed = (s: Parameters<typeof typedSample>[0]) => compileSample(typedSample(s));
const ALL = [...SAMPLES, ...UNFAMILIAR, workshop];

describe('invariant plan (C3-B)', () => {
  it('reuses structure constraints and creates the rest, with stable names', () => {
    const summary = (s: Parameters<typeof typedSample>[0]) =>
      invariantPlan(typed(s)).artifacts.map(
        (a) => `${a.ids.join('+')} ${a.kind} ${a.name}${a.reused ? ' (reused)' : ''}`,
      );
    expect(summary(barber)).toEqual([
      'INV-1 exclusion appointments_barber_id_starts_at_no_overlap (reused)',
    ]);
    expect(summary(grove)).toEqual([
      'INV-1 unique pledges_sapling_id_when_status_key',
      'INV-2 check saplings_species_length (reused)',
    ]);
    expect(summary(workflow)).toEqual([
      'INV-1 immutable goship_immutable_document_versions',
      'INV-2 unique approvals_version_id_approver_rule_key',
      'INV-4 unique workflow_states_workflow_id_name_rule_key',
    ]);
    // Two transition rules on one state field share one trigger; the machine's moves stay legal.
    expect(summary(workshop)).toEqual([
      'INV-1+INV-3 transition goship_transition_tasks_status',
      // C3-C1 (E1): last seat once is a remaining capacity over SeatTaking rows.
      'INV-2 capacity goship_capacity_seat_takings_seat_id',
    ]);
    const t = invariantPlan(typed(workshop)).artifacts[0]!;
    expect(t.kind === 'transition' && t.legal.map((m) => `${m.from}>${m.to}`)).toEqual([
      'todo>review',
      'review>done',
    ]);
    expect(t.kind === 'transition' && t.direct).toBe(false);
  });

  it('stored drafts (typed from structure only) gain only markers on constraints they already have', () => {
    for (const s of ALL) {
      const base = invariantPlan(compileSample(s));
      expect(base.artifacts.every((a) => a.reused)).toBe(true);
      expect(base.uncompiled).toEqual([]);
    }
    expect(invariantPlan(typed(review)).uncompiled).toEqual([]);
  });

  it('every artifact carries goship:INV-n; the API-role guard is Supabase only', () => {
    const c = typed(workshop);
    const supa = invariantsSql(c, SUPABASE_IDENTITY).join('\n');
    const own = invariantsSql(c, OWN_SERVER_IDENTITY).join('\n');
    expect(supa).toContain(
      `comment on trigger "goship_transition_tasks_status" on public."tasks" is 'goship:INV-1 goship:INV-3';`,
    );
    expect(supa).toContain(
      `comment on constraint "seats_left_range_rule" on public."seats" is 'goship:INV-2';`,
    );
    expect(supa).toContain(`current_user in ('anon', 'authenticated')`);
    expect(own).not.toContain('current_user');
    expect(own).toContain('cannot move from % to %');
    // The new rule constraint is added only when existing rows satisfy it.
    expect(supa).toContain(
      `if exists (select 1 from public."seats" where not ("left" >= 0)) then\n      raise exception 'Go Ship INV-2`,
    );
    expect(supabaseSql(c)).toContain('-- goship:INV-2 (capacity)');
  });

  it('rollback drops only the artifacts the newer revision created', () => {
    expect(invariantRollbackSql(compileSample(grove), typed(grove))).toEqual([
      'drop index if exists public."pledges_sapling_id_when_status_key";',
    ]);
    expect(invariantRollbackSql(typed(grove), typed(grove))).toEqual([]);
    // A reused structure constraint is never dropped by a rule rollback.
    expect(invariantRollbackSql(compileSample(barber), typed(barber))).toEqual([]);
  });

  it('long names are cut with a stable hash', () => {
    const long = `t_${'x'.repeat(80)}`;
    expect(ident(long)).toHaveLength(63);
    expect(ident(long)).toBe(ident(long));
    expect(ident('short')).toBe('short');
  });

  it('strict release: compiling database rules releases no operation', () => {
    for (const s of ALL) {
      const before = [...heldOperations(compileSample(s))].sort();
      const after = [...heldOperations(typed(s))].sort();
      // C3-C1: only the shipped stock trigger releases perfume's placeOrder (held untyped).
      const released = s.name === 'perfume' ? ['placeOrder'] : [];
      expect(after, s.name).toEqual(before.filter((id) => !released.includes(id)));
    }
    expect(heldOperations(typed(workshop))).toEqual(new Set(['takeSeat', 'submitReview']));
  });

  // C3-C1 recorded deviation (plan E1): the draft cannot name the server-set member column, so no
  // unique (seat, member) exists. INV-2 is the last seat only: no rule or case claims "one seat per
  // member", and takeSeat stays held. Releasing takeSeat (C3-D) fails here until it exists.
  it('workshop: per-member uniqueness is not claimed, and takeSeat stays held without it', () => {
    const c = typed(workshop);
    const taking = c.entities.find((e) => e.name === 'SeatTaking')!;
    const perMember =
      taking.uniques.length > 0 || taking.fields.some((f) => f.unique && f.column !== 'id');
    expect(perMember).toBe(false);
    expect(c.invariants.filter((v) => /member|twice|once per/i.test(v.statement))).toEqual([]);
    expect(invariantPlan(c).artifacts.find((x) => x.ids.includes('INV-2'))?.kind).toBe('capacity');
    expect(heldOperations(c).has('takeSeat')).toBe(true);
  });
});
