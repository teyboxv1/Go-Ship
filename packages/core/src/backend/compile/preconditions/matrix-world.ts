import { countSpec } from '../../test-fixtures-preconditions';
import { uid } from '../test-db';
import { AUTHOR, EDITOR, M, R1, R2, review } from './test-world';

/** The count-locking matrix (count-matrix.db.test.ts): each case's rule starts true; B's change makes it false. */
export const M2 = uid(101);
export const rv = (n: number) => uid(200 + n);
export const REFUSED = /^23514 goship:INV-2: Synthetic precondition$/;
// A second manuscript, and a reviewers table the reviews cascade from (cascade deletes fire triggers).
export const WORLD2 = `insert into public.manuscripts (id, title, abstract, status, author_id)
    values ('${M2}', 'T2', 'A2', 'in_review', '${AUTHOR}');
  create table public.t_reviewers (id uuid primary key);
  insert into public.t_reviewers values ('${R1}'), ('${R2}'), ('${EDITOR}'), ('${AUTHOR}');
  alter table public.reviews add constraint t_reviewer_fk foreign key (reviewer_id)
    references public.t_reviewers (id) on delete cascade`;

export type Case = {
  label: string;
  spec: ReturnType<typeof countSpec>;
  seed: string[];
  change: string;
  /** Qualifying reviews of M once B's change committed. */
  after: number;
};

export const del = (n: number) => `delete from public.reviews where id = '${rv(n)}'`;
export const verdict = (n: number, v: string) =>
  `update public.reviews set verdict = '${v}' where id = '${rv(n)}'`;
export const moveTo = (n: number, ms: string) =>
  `update public.reviews set manuscript_id = '${ms}' where id = '${rv(n)}'`;
export const cascade = (user: string) => `delete from public.t_reviewers where id = '${user}'`;
export const acc2 = [review(1, 'accept', R1), review(2, 'accept', R2)];

export const CASES: Case[] = [
  {
    label: '>= 2 loses a child: delete',
    spec: countSpec('>=', 2),
    seed: acc2,
    change: del(1),
    after: 1,
  },
  {
    label: '>= 2 loses a child: verdict out',
    spec: countSpec('>=', 2),
    seed: acc2,
    change: verdict(1, 'reject'),
    after: 1,
  },
  {
    label: '>= 2 loses a child: parent reference moved away',
    spec: countSpec('>=', 2),
    seed: acc2,
    change: moveTo(1, M2),
    after: 1,
  },
  {
    label: '> 1 loses a child: cascading delete',
    spec: countSpec('>', 1),
    seed: acc2,
    change: cascade(R1),
    after: 1,
  },
  {
    label: '> 1 loses a child: delete',
    spec: countSpec('>', 1),
    seed: acc2,
    change: del(2),
    after: 1,
  },
  {
    label: '<= 0 gains a child: insert',
    spec: countSpec('<=', 0, ['reject']),
    seed: [],
    change: review(1, 'reject', R1),
    after: 1,
  },
  {
    label: '< 1 gains a child: verdict in',
    spec: countSpec('<', 1, ['reject']),
    seed: [review(1, 'accept', R1)],
    change: verdict(1, 'reject'),
    after: 1,
  },
  {
    label: '<= 0 gains a child: parent reference moved in',
    spec: countSpec('<=', 0, ['reject']),
    seed: [review(1, 'reject', R1, M2)],
    change: moveTo(1, M),
    after: 1,
  },
  {
    label: '= 2 gains a child: insert',
    spec: countSpec('=', 2),
    seed: acc2,
    change: review(3, 'accept', EDITOR),
    after: 3,
  },
  {
    label: '= 2 gains a child: verdict in',
    spec: countSpec('=', 2),
    seed: [...acc2, review(3, 'reject', EDITOR)],
    change: verdict(3, 'accept'),
    after: 3,
  },
  {
    label: '= 2 loses a child: delete',
    spec: countSpec('=', 2),
    seed: acc2,
    change: del(1),
    after: 1,
  },
  {
    label: '= 2 loses a child: cascading delete',
    spec: countSpec('=', 2),
    seed: acc2,
    change: cascade(R2),
    after: 1,
  },
  {
    label: '<> 2 becomes equal: insert',
    spec: countSpec('<>', 2),
    seed: [review(1, 'accept', R1)],
    change: review(2, 'accept', R2),
    after: 2,
  },
  {
    label: '<> 2 becomes equal: delete',
    spec: countSpec('<>', 2),
    seed: [...acc2, review(3, 'accept', EDITOR)],
    change: del(3),
    after: 2,
  },
  {
    label: '<> 0 becomes equal: parent reference moved away',
    spec: countSpec('<>', 0),
    seed: [review(1, 'accept', R1)],
    change: moveTo(1, M2),
    after: 0,
  },
];
