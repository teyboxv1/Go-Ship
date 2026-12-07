import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { barber } from '../test-fixtures';
import { upgradeContract } from '../upgrade';
import { validateContract } from '../validate';
import { readContractContent } from '../versions/read-contract';
import { chainOf, decide, viewOf, type Choice } from './test-decide';
import { decisionViews, operationStates } from './view';

/*
 * C2-E across revisions: decisions survive a recompile from the stored draft (no AI), a widened
 * meaning is a new question, and historical contracts show their permissions as questions only.
 */

const YES: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };
const b = compileSample(barber);
const SEE_BARBERS = 'G-882c0c32'; // Customer may see every Barber (id, name).

describe('decisions across revisions', () => {
  it('a recompile from the same draft keeps the confirmation (zero AI)', () => {
    const on = decide(chainOf(b), [SEE_BARBERS, YES], ['G-50be84c7', YES]);
    const again = validateContract(
      { ...compileSample(barber), validation: [] },
      on.latest,
      on.stored,
    );
    expect(viewOf(again, SEE_BARBERS).state).toBe('confirmed');
    expect(operationStates(again).get('confirmAppointment')?.state).toBe('granted');
  });

  it('widening a confirmed permission asks again; the old meaning never covers the new field', () => {
    const on = decide(chainOf(b), [SEE_BARBERS, YES]);
    const wider = {
      ...compileSample(barber),
      entities: b.entities.map((e) =>
        e.name === 'Barber'
          ? { ...e, fields: [...e.fields, { ...e.fields.at(-1)!, name: 'phone', pii: true }] }
          : e,
      ),
      validation: [],
    };
    const next = validateContract(wider, on.latest, on.stored);
    const seeing = decisionViews(next).filter(
      (d) => d.entity === 'Barber' && d.who.kind === 'role' && d.action === 'read',
    );
    const withPhone = seeing.filter((d) => d.fields === 'all' || d.fields.includes('phone'));
    expect(withPhone.length).toBeGreaterThan(0);
    for (const d of withPhone) expect(d.state).not.toBe('confirmed');
    expect(next.grants.filter((g) => g.status === 'confirmed').map((g) => g.id)).not.toContain(
      withPhone[0]!.grant,
    );
  });
});

const FIX = join(__dirname, '..', '__fixtures__');
const HISTORICAL = [
  ...readdirSync(join(FIX, 'b5.5'))
    .filter((f) => f.endsWith('.contract.json'))
    .map((f) => join(FIX, 'b5.5', f)),
  ...['barber', 'marketplace-sellers', 'practice'].map((n) =>
    join(FIX, 'b5.4', `${n}.contract.json`),
  ),
];

describe.each(HISTORICAL.map((p) => [p.split(/[\\/]/).slice(-2).join('/'), p]))(
  'historical %s',
  (_name, path) => {
    it('shows its permissions as questions, never as confirmed, and leaves the row alone', () => {
      const raw = readFileSync(path, 'utf8');
      const stored = readContractContent(JSON.parse(raw));
      const { content } = upgradeContract(stored, 1);
      expect(readFileSync(path, 'utf8')).toBe(raw);
      const views = decisionViews(content);
      expect(views.some((d) => d.state === 'confirmed')).toBe(false);
      expect(content.grants.some((g) => g.status === 'confirmed')).toBe(false);
      expect(content.decisionLog).toBeUndefined();
    });
  },
);
