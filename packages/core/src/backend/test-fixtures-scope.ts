import type { BackendContractContent, Grant, GrantScope } from '@go-ship/schemas';
import { grant } from './grants/test-grants';
import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';
import type { GrantFixture } from './test-fixtures-grants';

/*
 * R-D row-scope × field-scope fixture (tests only): ONE role, two direct operations per write on
 * the same table, each with its own rows and its own field. Editors retitle their own cards and
 * moderate (status) every card; they write notes (text) on their own cards and flag any card's
 * notes. On Supabase both operations are the one database role `authenticated`.
 */

const editor = { kind: 'role' as const, role: 'Editor' };
const list = (entity: string, ...fields: string[]) => ({
  kind: 'list' as const,
  fields: fields.map((field) => ({ entity, field })),
});

export const pad: Sample = {
  name: 'pad',
  blueprint: bp('Editors keep their own cards and moderate everyone’s.', ['Edit a card']),
  spec: spec(
    [
      entity('Card', [f('title', 'string', 'optional'), f('status', 'string', 'optional')]),
      entity('Note', [
        f('card', 'Card id'),
        f('text', 'string', 'optional'),
        f('flag', 'string', 'optional'),
      ]),
    ],
    ['Editor'],
    [rule('R1', 'Cards', 'Editors edit their own cards and moderate every card')],
  ),
  draft: {
    operations: [
      op('listCards', 'query', 'authenticated', 'Card', 'Editor', '', 'none', 'read'),
      op('listNotes', 'query', 'authenticated', 'Note', 'Editor', '', 'none', 'read'),
      op('editMyCard', 'command', 'authenticated', 'Card', 'Editor', 'title', 'none', 'update'),
      op('moderateCard', 'command', 'authenticated', 'Card', 'Editor', 'status', 'none', 'update'),
      op(
        'noteMyCard',
        'command',
        'authenticated',
        'Note, Card',
        'Editor',
        'card, text',
        'none',
        'create',
      ),
      op(
        'flagCard',
        'command',
        'authenticated',
        'Note, Card',
        'Editor',
        'card, flag',
        'none',
        'create',
      ),
    ],
    invariants: [],
    stateMachines: [],
    queryPatterns: [],
    ownership: ['Card: editor', 'Note: via Card'],
    checks: [],
    derived: [],
  },
};

type C = BackendContractContent;
const ownPath = (c: C, entity: string): GrantScope => ({
  kind: 'own',
  path: c.entities.find((e) => e.name === entity)!.owner.path,
});

/** Editors read every card and note; update/create scopes and fields per operation. */
const decide =
  (titleFields: string[], statusGrant: boolean) =>
  (c: C): Grant[] => [
    grant({ principal: editor, entity: 'Card', action: 'read' }),
    grant({ principal: editor, entity: 'Note', action: 'read' }),
    grant({
      principal: editor,
      entity: 'Card',
      action: 'update',
      scope: ownPath(c, 'Card'),
      fields: list('Card', ...titleFields),
    }),
    grant({
      principal: editor,
      entity: 'Note',
      action: 'create',
      scope: ownPath(c, 'Note'),
      fields: list('Note', 'card', 'text'),
    }),
    ...(statusGrant
      ? [
          grant({
            principal: editor,
            entity: 'Card',
            action: 'update',
            fields: list('Card', 'status'),
          }),
          grant({
            principal: editor,
            entity: 'Note',
            action: 'create',
            fields: list('Note', 'card', 'flag'),
          }),
        ]
      : []),
  ];

/** Both scopes confirmed: own rows for title/text, every row for status/flag. */
export const padBoth: GrantFixture = {
  name: 'pad-both',
  sample: pad,
  decide: decide(['title'], true),
};
/** The every-row grants withdrawn in a later revision. */
export const padRevoked: GrantFixture = {
  ...padBoth,
  name: 'pad-revoked',
  keep: (g) => g.scope.kind !== 'all' || g.action === 'read',
};
/** Changed: the own-rows grant widened to title and status (still own rows). */
export const padChanged: GrantFixture = {
  name: 'pad-changed',
  sample: pad,
  decide: decide(['title', 'status'], true),
};
/** Only the own-rows grants were ever confirmed. */
export const padOwn: GrantFixture = {
  name: 'pad-own',
  sample: pad,
  decide: decide(['title'], false),
};

/**
 * Positive control on a plain field: `status` is server-set in Go Ship (the caller never sends it),
 * so the control renames it `priority`; one own-rows grant covering both fields keeps both live.
 */
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x).replace(/status/g, 'priority')) as T;
export const padOwnBoth: GrantFixture = {
  name: 'pad-own-both',
  sample: plain({ ...pad, name: 'pad-own-both' }),
  decide: decide(['title', 'priority'], false),
};
