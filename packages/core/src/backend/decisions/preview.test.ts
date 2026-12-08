import type { BackendContractContent, PermissionDecisionInput } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../shared/result';
import { compileSample } from '../test-compile';
import { barber, SAMPLES } from '../test-fixtures';
import { workflow, facility } from '../test-fixtures-workflows';
import { decisionImpact, previewDecisions } from './preview';
import { chainOf, decide, refOf, viewOf, type Choice } from './test-decide';
import { decisionViews, operationStates } from './view';

/*
 * C2 remediation: the permission-impact preview is the decision itself, applied without saving.
 * What it lists is exactly what saving changes (every sample, every choice), it follows shared
 * tables and linked rows, and it tells a held permission apart from a held business rule.
 */

type C = BackendContractContent & { revision: number };
const YES: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };
const NO: Choice = { choice: 'deny' };

/** The operation states that actually change when `choice` is saved. */
function savedDiff(c: C, earlier: BackendContractContent[], grant: string, choice: Choice) {
  const after = decide({ latest: c, stored: earlier }, [grant, choice]).latest;
  const before = operationStates(c);
  return [...operationStates(after).values()]
    .filter((a) => before.get(a.operation)?.state !== a.state)
    .map((a) => `${a.operation}:${before.get(a.operation)?.state}->${a.state}`)
    .sort();
}

const asKeys = (xs: { operation: string; before: string; after: string }[] | null) =>
  (xs ?? []).map((x) => `${x.operation}:${x.before}->${x.after}`).sort();

describe('C2 remediation: permission-impact preview', () => {
  for (const s of [...SAMPLES, workflow, facility])
    it(`${s.name}: Allow and Nobody list exactly what saving changes`, () => {
      const c = chainOf(compileSample(s)).latest;
      for (const v of decisionViews(c).filter((d) => !d.unsupportedReasons.length)) {
        const impact = decisionImpact(c, [], v);
        expect(asKeys(impact.confirm), `${v.grant} allow`).toEqual(savedDiff(c, [], v.grant, YES));
        expect(asKeys(impact.deny), `${v.grant} nobody`).toEqual(savedDiff(c, [], v.grant, NO));
        expect(impact.undo, v.grant).toBeNull();
      }
    });

  it('barber: Nobody on a shared permission shows operations it takes away transitively', () => {
    const ch = decide(chainOf(compileSample(barber)), ['G-a31565f0', YES]);
    const deny = decisionViews(ch.latest)
      .filter((v) => v.state === 'needs-decision' && !v.unsupportedReasons.length)
      .map((v) => decisionImpact(ch.latest, ch.stored, v).deny ?? []);
    const lost = deny.flat().filter((x) => x.after === 'held');
    // listBarbers is not decided by the grant itself: it is held through the shared table.
    expect(lost.map((x) => x.operation)).toEqual(
      expect.arrayContaining(['listBarbers', 'createAppointment']),
    );
    expect(lost.every((x) => x.heldFor.includes('permission'))).toBe(true);
  });

  it('Undo lists what revoking a saved decision changes, and matches saving it', () => {
    const base = chainOf(compileSample(barber));
    const ch = decide(base, ['G-a31565f0', YES]);
    const v = viewOf(ch.latest, 'G-a31565f0');
    const impact = decisionImpact(ch.latest, ch.stored, v);
    expect(impact.confirm).toBeNull();
    expect(impact.deny).toBeNull();
    expect(asKeys(impact.undo)).toEqual(
      savedDiff(ch.latest, ch.stored, 'G-a31565f0', { choice: 'revoke' }),
    );
    expect(impact.undo!.length).toBeGreaterThan(0);
  });

  it('a rule hold says "rule" (no permission unlocks it); a permission hold says "permission"', () => {
    // moveDocument is held for its rule today and stays held (for the rule) once every permission
    // is allowed, so no Allow preview ever shows it becoming usable.
    const c = chainOf(compileSample(workflow)).latest;
    expect(operationStates(c).get('moveDocument')?.heldFor).toContain('rule');
    const ids = decisionViews(c)
      .filter((v) => !v.unsupportedReasons.length)
      .map((v) => [v.grant, YES] as [string, Choice]);
    for (const v of decisionViews(c).filter((d) => !d.unsupportedReasons.length))
      for (const x of decisionImpact(c, [], v).confirm ?? [])
        if (x.operation === 'moveDocument') expect(x.after).toBe('held');
    const all = decide(chainOf(c), ...ids).latest;
    const move = operationStates(all).get('moveDocument');
    expect(move?.state).toBe('held');
    expect(move?.heldFor).toContain('rule');
    const f = chainOf(compileSample(facility)).latest;
    const nobody = decisionViews(f)
      .filter((v) => !v.unsupportedReasons.length)
      .flatMap((v) => decisionImpact(f, [], v).deny ?? []);
    const list = nobody.filter((x) => x.operation === 'listEquipment');
    expect(list.length).toBeGreaterThan(0);
    for (const x of list) expect(x.heldFor).toEqual(['permission']);
  });

  it('fewer fields previews like saving it', () => {
    for (const s of SAMPLES) {
      const c = chainOf(compileSample(s)).latest;
      const v = decisionViews(c).find(
        (d) => !d.unsupportedReasons.length && d.narrowable.length > 1,
      );
      if (!v) continue;
      const fields = v.narrowable.slice(0, 1);
      const choice: Choice = { ...YES, choice: 'narrow', fields };
      const preview = previewDecisions(c, [], [{ ...refOf(v), ...choice }]);
      expect(asKeys(preview), `${s.name} ${v.grant}`).toEqual(savedDiff(c, [], v.grant, choice));
      return;
    }
    throw new Error('no sample has a narrowable permission');
  });

  it('a stale revision is refused, as saving would be; nothing is stored', () => {
    const c = chainOf(compileSample(barber)).latest;
    const v = viewOf(c, 'G-a31565f0');
    const d: PermissionDecisionInput = { ...refOf(v), ...YES };
    expect(() => previewDecisions(c, [], [d], c.revision + 1)).toThrow(DomainError);
    const copy = structuredClone(c);
    previewDecisions(c, [], [d]);
    expect(c).toEqual(copy);
  });
});
