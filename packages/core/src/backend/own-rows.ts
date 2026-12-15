import type {
  BackendContractContent,
  ContractEntity,
  Operation,
  Principal,
  QueryPattern,
} from '@go-ship/schemas';
import { SIGNED_IN } from './access/roles';
import { ownerRef, ownsItself } from './resolve';

/*
 * Whose rows a query is for, settled once and stored on the operation (`ownRows`), as its effect
 * is. The servers, the tests and the documents read only that stored answer: renaming an operation
 * never changes which rows it returns. Where the answer comes from, in order:
 *   declared         its query pattern says so (`Tool: filter ownerId=me; by listMyTools`);
 *   structural       every way it filters names the signed-in person and nothing to search by;
 *   legacy-inferred  only its name says so (older drafts): narrowed, and shown for review.
 * It only narrows. An operation with no answer returns what the confirmed permissions allow.
 */

type C = BackendContractContent;
type OwnRows = NonNullable<Operation['ownRows']>;

const NAMED = /^(my|mine|own|current|me)$/;

/** The last resort for drafts that say nothing else: `listMyTools`, `getCurrentMember`. */
const namedMine = (id: string) =>
  id
    .split(/(?=[A-Z])|[_\-\s]+/)
    .slice(0, 2)
    .some((w) => NAMED.test(w.toLowerCase()));

/** Does this column hold a person's account id (the row's owner, or a link to an account table)? */
export function isPersonColumn(c: Pick<C, 'entities'>, e: ContractEntity, column: string): boolean {
  const own = ownerRef(e);
  if (e.owner.via === 'self' && own && !own.parent && own.column === column) return true;
  const target = e.fields.find((f) => f.column === column)?.ref;
  const account = c.entities.find((x) => x.name === target);
  return !!account && ownsItself(account);
}

const patternsOf = (c: C, op: Operation, e: ContractEntity) =>
  c.queryPatterns.filter((p) => p.by === op.id && p.entity === e.name);

const isText = (e: ContractEntity, column: string) =>
  e.fields.find((f) => f.column === column)?.type === 'text';

/** The person columns a query filters by. */
export const personFilters = (c: C, op: Operation, e: ContractEntity): string[] => [
  ...new Set(
    patternsOf(c, op, e)
      .flatMap((p) => p.filter)
      .filter((col) => isPersonColumn(c, e, col)),
  ),
];

const principalRole = (p: Principal) =>
  p.kind === 'role' ? p.role : p.kind === 'signed-in' ? SIGNED_IN : null;

/**
 * Is the query for a role that works with everyone's rows (an admin's orders by customer)? Then a
 * person it filters by is one it chooses. Told from the permissions: the role reads every row of
 * the table, or is staff with no read of its own rows.
 */
function forEveryone(c: C, op: Operation, e: ContractEntity): boolean {
  const scopes = (role: string): string[] => [
    ...(c.grants ?? [])
      .filter((g) => principalRole(g.principal) === role)
      .filter((g) => g.entity === e.name && g.action === 'read' && !g.where.length)
      .map((g) => g.scope.kind as string),
    ...c.policies
      .filter((p) => p.role === role && p.entity === e.name && p.action === 'read')
      .filter((p) => !p.where.length)
      .map((p) => p.condition as string),
  ];
  const anyone = scopes(SIGNED_IN).filter((k) => k !== 'all');
  const staff = (role: string) =>
    ['staff', 'admin'].includes(c.roles.find((x) => x.name === role)?.auth ?? '');
  return op.roles.some((role) => {
    const kinds = scopes(role);
    return (
      kinds.includes('all') || (staff(role) && ![...kinds, ...anyone].some((k) => k !== 'none'))
    );
  });
}

const personal = (c: C, e: ContractEntity) => (p: QueryPattern) =>
  p.filter.some((col) => isPersonColumn(c, e, col)) && !p.filter.some((col) => isText(e, col));

/** Whose rows the query is for, from the draft and its structure; null when nothing says so. */
export function inferOwnRows(c: C, op: Operation): OwnRows | null {
  const e = c.entities.find((x) => x.name === op.entities[0]);
  if (!e || op.kind !== 'query') return null;
  const patterns = patternsOf(c, op, e);
  const said = patterns.filter((p) => p.mine);
  if (said.length)
    return { columns: [...new Set(said.flatMap((p) => p.mine!))], source: 'declared' };
  if (op.exposure !== 'authenticated') return null;
  const asked = personFilters(c, op, e);
  if (patterns.length && !forEveryone(c, op, e) && patterns.every(personal(c, e)))
    return { columns: asked, source: 'structural' };
  if (!namedMine(op.id) || e.owner.via === 'none') return null;
  const own = e.owner.via === 'self' ? ownerRef(e) : null;
  const owner = own && !own.parent ? [own.column] : [];
  return { columns: asked.length && !ownsItself(e) ? asked : owner, source: 'legacy-inferred' };
}

/**
 * The same operation in the revision before: by id, else the one it replaced (a rename keeps the
 * rule or screen it serves and its table).
 */
function before(c: C, op: Operation, previous: C | null): Operation | undefined {
  const same = previous?.operations.find((o) => o.id === op.id);
  if (same) return same;
  const gone = (previous?.operations ?? []).filter(
    (o) =>
      o.kind === op.kind &&
      o.source === op.source &&
      o.entities[0] === op.entities[0] &&
      !c.operations.some((x) => x.id === o.id),
  );
  return gone.find((o) => o.ownRows);
}

/** The stored answer, else a new one, else the last revision's: a scope is never lost unsaid. */
export function settleOwnRows(c: C, op: Operation, previous: C | null): OwnRows | null {
  return op.ownRows ?? inferOwnRows(c, op) ?? before(c, op, previous)?.ownRows ?? null;
}
