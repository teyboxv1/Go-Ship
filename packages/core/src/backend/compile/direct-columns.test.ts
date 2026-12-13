import { describe, expect, it } from 'vitest';
import { activateGrants } from '../grants/activate';
import { confirming } from '../grants/test-grants';
import { compileSample } from '../test-compile';
import { deskBoth, deskSolo } from '../test-fixtures-desk';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { typedSample } from '../test-fixtures-typed';
import { directWriteColumns } from './direct-columns';
import { appNamed } from './test-direct-db';

/* R-D: what a direct write may set, per table, from the operations and the grants. */

const proposed = (name: string) => compileSample(typedSample(appNamed(name)));
const confirmedOf = (name: string) => {
  const c = proposed(name);
  return activateGrants(
    confirming(
      c,
      c.grants.map((g) => g.id),
    ),
  );
};
const cols = (c: ReturnType<typeof proposed>, entity: string, action: 'create' | 'update') =>
  directWriteColumns(
    c,
    c.entities.find((e) => e.name === entity)!,
    action,
  );

describe('directWriteColumns (R-D)', () => {
  it('a table-transport operation gives exactly its inputs', () => {
    const w = proposed('workshop');
    expect(cols(w, 'Task', 'create')).toEqual(['project_id', 'title']); // createTask
    expect(cols(w, 'Task', 'update')).toEqual(['title']); // frobTask (renameTask is a function)
    expect(cols(proposed('clinic'), 'Visit', 'update')).toEqual(['reason']);
    expect(cols(proposed('facility'), 'SiteAccess', 'update')).toEqual(['note']);
    expect(cols(proposed('facility'), 'Inspection', 'update')).toEqual(['result', 'notes']);
  });

  it('functions, edge code and tables no operation writes get nothing', () => {
    expect(cols(proposed('facility'), 'Reservation', 'update')).toEqual([]);
    expect(cols(proposed('clinic'), 'Visit', 'create')).toEqual([]);
    expect(cols(proposed('barber'), 'Appointment', 'create')).toEqual([]);
    expect(cols(proposed('perfume'), 'Order', 'create')).toEqual([]);
    expect(cols(proposed('workshop'), 'Project', 'update')).toEqual([]);
  });

  it('a held operation opens nothing', () => {
    expect(cols(proposed('marketplace'), 'Offer', 'create')).toEqual([]); // makeOffer held
    expect(cols(proposed('workshop'), 'SeatTaking', 'create')).toEqual([]); // takeSeat held
    expect(cols(proposed('huddle'), 'Session', 'update')).toEqual([]); // openSession held
  });

  it('confirmed grants never widen it, and a revoked grant leaves nothing', () => {
    for (const name of ['facility', 'clinic', 'workshop'])
      for (const e of proposed(name).entities)
        for (const a of ['create', 'update'] as const)
          expect(cols(confirmedOf(name), e.name, a)).toEqual(
            cols(proposed(name), e.name, a).filter((x) =>
              cols(confirmedOf(name), e.name, a).includes(x),
            ),
          );
    const fx = GRANT_FIXTURES.find((x) => x.name === 'barber-revoked')!;
    const c = withConfirmedGrants(fx, compileSample(fx.sample));
    for (const e of c.entities)
      for (const a of ['create', 'update'] as const)
        expect(directWriteColumns(c, e, a)).toEqual([]);
  });

  it("per actor: one role never gets another role's fields on a shared table", () => {
    const both = withConfirmedGrants(deskBoth, compileSample(deskBoth.sample));
    const solo = withConfirmedGrants(deskSolo, compileSample(deskSolo.sample));
    for (const a of ['create', 'update'] as const) expect(cols(both, 'Card', a)).toEqual([]);
    expect(cols(solo, 'Card', 'update')).toEqual(['title', 'label']);
    expect(cols(solo, 'Card', 'create')).toEqual(['board_id', 'title', 'label']);
  });
});
