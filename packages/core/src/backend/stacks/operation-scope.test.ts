import { describe, expect, it } from 'vitest';
import { toolLibrary } from '../test-fixtures-toollib';
import { runtimeContract } from './typescript/runtime-contract';

/*
 * Output quality F-02, F-12: a permission on a table is not what one list is for. Personal lists
 * return the person's own rows, and a calendar's dates-only read never serves the booking lists.
 * Which list is personal is settled in own-rows.ts (tested there).
 */

const rc = runtimeContract(toolLibrary());
const mine = (id: string) => rc.operations.find((o) => o.id === id)?.query as { mine?: string };

describe('personal lists', () => {
  it('return the own rows, as each party of a booking', () => {
    expect(mine('listMyTools').mine).toBe('"tools"."owner_id" = {{user}}');
    expect(mine('listMyBookings').mine).toBe(
      '"bookings"."borrower_id" = {{user}} or "bookings"."owner_id" = {{user}}',
    );
    expect(mine('listIncomingRequests').mine).toBe('"bookings"."owner_id" = {{user}}');
    expect(mine('getCurrentMember').mine).toBe('"members"."id" = {{user}}');
  });

  it('leave the shared lists alone', () => {
    expect(mine('browseTools').mine).toBeUndefined();
    expect(mine('getToolAvailability').mine).toBeUndefined();
  });
});

describe('a dates-only read', () => {
  const limited = rc.policies.filter((p) => p.entity === 'Booking' && p.operations);

  it('serves only the operation it was made for', () => {
    expect(limited.length).toBeGreaterThan(0);
    for (const p of limited) {
      expect(p.operations).toEqual(['getToolAvailability']);
      expect(p.fields).toEqual(expect.arrayContaining(['start_date', 'end_date']));
    }
  });

  it('is the only rule that shows a booking to someone who is not part of it', () => {
    const wide = rc.policies.filter(
      (p) => p.entity === 'Booking' && p.action === 'read' && p.condition === 'all',
    );
    expect(wide).toEqual(limited);
  });
});
