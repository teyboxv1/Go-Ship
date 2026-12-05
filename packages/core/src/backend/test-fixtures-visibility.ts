import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';
import { marketplace } from './test-fixtures';

/*
 * C0 release fixes (sensitive public reads, false rule enforcement). Tests only.
 * - `directory`: a public catalog (Item), private resident records whose sensitive fields have
 *   names no word list knows (`diagnosis`, `ssn_last4`), and members' own posts.
 * - `directoryPublic`: the same app where a public screen explicitly shows residents.
 * - `liveListings`: the marketplace with R1 tied to a column and a `status = live` filter.
 */

const directorySpec = spec(
  [
    entity('Item', [f('name', 'string'), f('price', 'number')]),
    entity('Resident', [
      f('displayName', 'string'),
      f('homeLocation', 'string'),
      f('diagnosis', 'text'),
      f('ssnLast4', 'string'),
    ]),
    entity('Post', [f('body', 'text')]),
  ],
  ['Member'],
  [rule('R1', 'Posts', 'Members edit only their own posts')],
);

const directoryDraft = {
  operations: [
    op('browseItems', 'query', 'public', 'Item', 'Member', '', 'none', 'read'),
    op('listResidents', 'query', 'authenticated', 'Resident', 'Member', '', 'none', 'read'),
    op('residentStats', 'query', 'authenticated', 'Resident', 'Member', '', 'none', 'read'),
    op('createPost', 'command', 'authenticated', 'Post', 'Member', 'body', 'none', 'create'),
    op('listMyPosts', 'query', 'authenticated', 'Post', 'Member', '', 'none', 'read'),
  ],
  invariants: [
    {
      rule: 'R1',
      statement: 'Own posts only',
      enforcement: 'service' as const,
      location: 'createPost',
    },
  ],
  stateMachines: [],
  queryPatterns: [
    'Item: filter price; sort name; by browseItems',
    'Resident: count; group home_location; by residentStats',
  ],
  ownership: ['Post: member'],
  checks: [],
  derived: [],
};

export const directory: Sample = {
  name: 'directory',
  blueprint: bp('Members post updates, browse the shop and see the resident directory.', [
    'Browse items',
    'Resident directory',
    'Post updates',
  ]),
  spec: directorySpec,
  draft: directoryDraft,
};

export const directoryPublic: Sample = {
  ...directory,
  name: 'directory-public',
  draft: {
    ...directoryDraft,
    operations: [
      ...directoryDraft.operations,
      op('browseResidents', 'query', 'public', 'Resident', 'Member', '', 'none', 'read'),
    ],
  },
};

export const liveListings: Sample = {
  ...marketplace,
  name: 'live-listings',
  draft: {
    ...marketplace.draft,
    invariants: marketplace.draft.invariants.map((v) =>
      v.rule === 'R1' ? { ...v, location: 'Listing(status)' } : v,
    ),
    queryPatterns: ['Listing: filter status=live, price; sort createdAt; by browseListings'],
  },
};
