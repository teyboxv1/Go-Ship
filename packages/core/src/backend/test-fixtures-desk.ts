import type { Grant } from '@go-ship/schemas';
import { grant } from './grants/test-grants';
import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';
import type { GrantFixture } from './test-fixtures-grants';

/*
 * R-D cross-actor fixture (tests only): two roles write the same Card rows directly, each through
 * its own operation with its own field — writers set the title, taggers the label — and both may
 * see every card (overlapping rows). On Supabase both are the one database role `authenticated`.
 */

const role = (r: string) => ({ kind: 'role' as const, role: r });

export const desk: Sample = {
  name: 'desk',
  blueprint: bp('Writers title cards; taggers label them.', ['Title a card', 'Label a card']),
  spec: spec(
    [
      entity('Board', [f('name', 'string')]),
      entity('Card', [
        f('board', 'Board id'),
        f('title', 'string', 'optional'),
        f('label', 'string', 'optional'),
      ]),
    ],
    ['Writer', 'Tagger'],
    [rule('R1', 'Cards', 'Writers title cards, taggers label them')],
  ),
  draft: {
    operations: [
      op('listCards', 'query', 'authenticated', 'Card', 'Writer, Tagger', '', 'none', 'read'),
      op(
        'addCard',
        'command',
        'authenticated',
        'Card, Board',
        'Writer',
        'board, title',
        'none',
        'create',
      ),
      op(
        'fileCard',
        'command',
        'authenticated',
        'Card, Board',
        'Tagger',
        'board, label',
        'none',
        'create',
      ),
      op('retitleCard', 'command', 'authenticated', 'Card', 'Writer', 'title', 'none', 'update'),
      op('labelCard', 'command', 'authenticated', 'Card', 'Tagger', 'label', 'none', 'update'),
    ],
    invariants: [],
    stateMachines: [],
    queryPatterns: [],
    ownership: [],
    checks: [],
    derived: [],
  },
};

/** Every field for both roles: uniform grants, so the C2 grant-field rule alone lets it through. */
const everyField = (roles: string[]): Grant[] =>
  roles.flatMap((r) => [
    grant({ principal: role(r), entity: 'Board', action: 'read' }),
    ...(['read', 'create', 'update'] as const).map((action) =>
      grant({ principal: role(r), entity: 'Card', action }),
    ),
  ]);

/** Both roles confirmed with every field (the operations still accept different fields). */
export const deskBoth: GrantFixture = {
  name: 'desk-both',
  sample: desk,
  decide: () => everyField(['Writer', 'Tagger']),
};

/** Only writers confirmed: taggers' grants never confirmed (or revoked in a later revision). */
export const deskWriters: GrantFixture = {
  name: 'desk-writers',
  sample: desk,
  decide: () => everyField(['Writer']),
};

/** Positive control: one role owns both operations, so its column grant may be their union. */
export const deskSolo: GrantFixture = {
  name: 'desk-solo',
  sample: {
    ...desk,
    name: 'desk-solo',
    draft: {
      ...desk.draft,
      operations: desk.draft.operations.map((o) => ({ ...o, roles: 'Writer' })),
    },
  },
  decide: () => everyField(['Writer']),
};
