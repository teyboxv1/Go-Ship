import type { ContractDraftAiCall } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from './test-compile';
import { SAMPLES } from './test-fixtures';
import { toolLibrary } from './test-fixtures-toollib';
import { heldOperations, validateContract } from './validate';
import { runtimeContract } from './stacks/typescript/runtime-contract';

/*
 * Whose rows a query returns is a stored fact of the contract, not its name: the same draft with
 * other operation names gives the same access, and what cannot be settled is said, never widened.
 */

const c = toolLibrary();
const own = (id: string, x = c) => x.operations.find((o) => o.id === id)?.ownRows;
const findings = (code: string, x = c) =>
  x.validation.filter((f) => f.code === code).map((f) => f.subject);

/** The draft with operations renamed everywhere it names them. */
const renamed = (names: Record<string, string>) => (d: ContractDraftAiCall) =>
  JSON.parse(
    Object.entries(names).reduce(
      (s, [from, to]) => s.replace(new RegExp(`\\b${from}\\b`, 'g'), to),
      JSON.stringify(d),
    ),
  ) as ContractDraftAiCall;

/** What the server enforces for an operation's reads: its rows, and the rules that serve it. */
function access(x: typeof c, id: string) {
  const rc = runtimeContract(x);
  const op = rc.operations.find((o) => o.id === id)!;
  const serves = rc.policies.filter(
    (p) =>
      p.entity === op.entity &&
      p.action === 'read' &&
      !('operations' in p && !p.operations?.includes(id)),
  );
  return {
    mine: (op.query as { mine?: string }).mine,
    related: 'related' in op ? op.related : undefined,
    rules: serves.map((p) => [p.role, p.condition, p.party, p.where, p.fields]),
  };
}

describe('whose rows a query is for', () => {
  it('is read from what the query filters by', () => {
    expect(own('listMyTools')).toEqual({ columns: ['owner_id'], source: 'structural' });
    expect(own('listMyBookings')).toEqual({
      columns: ['borrower_id', 'owner_id'],
      source: 'structural',
    });
    expect(own('listIncomingRequests')?.columns).toEqual(['owner_id']);
    expect(own('listNotifications')?.columns).toEqual(['recipient_id']);
  });

  it('is declared with `=me`, whatever the operation is called', () => {
    const x = toolLibrary('typescript', (d) => ({
      ...d,
      queryPatterns: [...d.queryPatterns, 'Tool: filter ownerId=me; by getTool'],
    }));
    expect(own('getTool', x)).toEqual({ columns: ['owner_id'], source: 'declared' });
    // Never a stored value to compare with, and never an index on the word "me".
    expect(x.queryPatterns.flatMap((p) => p.where).some((w) => w.value === 'me')).toBe(false);
  });

  it('a name alone narrows the list, and is shown for review', () => {
    expect(own('getCurrentMember')).toEqual({ columns: ['id'], source: 'legacy-inferred' });
    expect(findings('own-rows-legacy-inferred')).toContain('getCurrentMember');
  });

  it('what is not settled is said: a list that can filter by a person but shows everyone', () => {
    expect(own('browseTools')).toBeUndefined();
    expect(findings('own-rows-unclear')).toEqual(['browseTools']);
  });

  it('a declared scope that cannot be enforced holds the operation', () => {
    const x = toolLibrary('typescript', (d) => ({
      ...d,
      queryPatterns: [...d.queryPatterns, 'Tool: filter name=me; by getTool'],
    }));
    expect(heldOperations(x).has('getTool')).toBe(true);
  });

  it('never resolves to a filter that lets everyone through, on any sample', () => {
    for (const s of SAMPLES)
      for (const op of runtimeContract(compileSample(s, 'typescript')).operations)
        if ('ownRows' in op && op.ownRows)
          expect((op.query as { mine?: string }).mine, `${s.name} ${op.id}`).toBeTruthy();
  });
});

describe('renaming an operation', () => {
  const NAMES = {
    listMyTools: 'toolShelf',
    listMyBookings: 'bookingOverview',
    listIncomingRequests: 'requestsToReview',
    browseTools: 'listMyNeighbourhood',
    getBooking: 'openBooking',
    getToolAvailability: 'calendarDays',
  };
  const x = toolLibrary('typescript', renamed(NAMES));

  it('never changes which rows or fields it returns', () => {
    for (const [from, to] of Object.entries(NAMES).filter(([f]) => f !== 'browseTools'))
      expect(access(x, to), to).toEqual(access(c, from));
  });

  it('a misleading name can only narrow, and is shown for review', () => {
    expect(own('listMyNeighbourhood', x)?.columns).toEqual(['owner_id']);
    expect(findings('own-rows-legacy-inferred', x)).toContain('listMyNeighbourhood');
  });

  it('keeps a scope only its old name gave', () => {
    const next = toolLibrary('typescript', renamed({ getCurrentMember: 'fetchAccount' }));
    expect(own('fetchAccount', next)).toBeUndefined();
    expect(own('fetchAccount', validateContract(next, c))?.columns).toEqual(['id']);
  });

  it('a read made for one list never becomes a read for every list', () => {
    const only = toolLibrary('typescript', (d) => ({
      ...renamed({ getToolAvailability: 'calendarDays' })(d),
      invariants: d.invariants,
      permissions: d.permissions,
    }));
    const wide = { ...only, policies: c.policies };
    const limited = runtimeContract(wide).policies.filter(
      (p) => p.entity === 'Booking' && p.condition === 'all',
    );
    expect(limited.length).toBeGreaterThan(0);
    for (const p of limited) expect(p.operations).toEqual([]);
  });
});
