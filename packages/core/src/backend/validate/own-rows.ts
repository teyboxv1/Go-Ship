import type { Operation, ValidationFinding } from '@go-ship/schemas';
import { isPersonColumn, personFilters, settleOwnRows } from '../own-rows';
import { EFFECT_HOLD } from './effects';
import { clone, finding, type Contract, type Pass } from './finding';

/*
 * Pass 6: settles whose rows each query is for (own-rows.ts) and says what could not be settled.
 * A declared scope Go Ship cannot enforce holds the operation; a guess is always shown.
 */

const judgment = (code: string, message: string, op: Operation) =>
  finding(6, code, 'judgment', message, op.id);

function check(c: Contract, op: Operation): ValidationFinding[] {
  const e = c.entities.find((x) => x.name === op.entities[0]);
  if (!e || op.kind !== 'query' || op.exposure === 'internal') return [];
  const own = op.ownRows;
  if (!own) {
    const people = op.exposure === 'authenticated' ? personFilters(c, op, e) : [];
    return people.length
      ? [
          judgment(
            'own-rows-unclear',
            `${op.id} can filter by ${people.join(', ')} but is not limited to the signed-in person's rows: it returns every row the confirmed permissions allow. Check that it is meant to show other people's rows.`,
            op,
          ),
        ]
      : [];
  }
  const wrong = own.columns.filter((col) => !isPersonColumn(c, e, col));
  if (wrong.length || (!own.columns.length && e.owner.via === 'none'))
    return [
      finding(
        6,
        EFFECT_HOLD,
        'failed',
        `${op.id} is held: it must return only the signed-in person's rows, but ${wrong.length ? `${e.name}.${wrong.join(', ')} does not name a person` : `${e.name} rows belong to nobody`}.`,
        op.id,
      ),
    ];
  return own.source === 'legacy-inferred'
    ? [
        judgment(
          'own-rows-legacy-inferred',
          `${op.id} returns only the signed-in person's own rows: only its name says so. Confirm it.`,
          op,
        ),
      ]
    : [];
}

export const ownRows =
  (previous: Contract | null): Pass =>
  (c) => {
    const next = clone(c);
    for (const op of next.operations) {
      const own = settleOwnRows(next, op, previous);
      if (own) op.ownRows = own;
    }
    return { contract: next, findings: next.operations.flatMap((op) => check(next, op)) };
  };
