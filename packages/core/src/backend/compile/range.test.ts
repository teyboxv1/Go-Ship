import { describe, expect, it } from 'vitest';
import { inclusiveRange, rangeSql } from './range';

const field = (column: string, type: string, notes = '') => ({ column, type, notes });
const entity = (endNotes: string, type = 'date') =>
  ({
    fields: [field('start_date', type), field('end_date', type, endNotes)],
  }) as unknown as Parameters<typeof inclusiveRange>[0];

describe('booking ranges (V1 C5)', () => {
  it('books the end day too when the dates are inclusive', () => {
    expect(inclusiveRange(entity('ISO date (day), inclusive'), 'start_date', 'end_date')).toBe(
      true,
    );
    expect(rangeSql(true, 's', 'e', true)).toBe("daterange(s, e, '[]')");
  });

  it('keeps a stay half-open: checkout day is the next check-in', () => {
    expect(inclusiveRange(entity('Checkout day'), 'start_date', 'end_date')).toBe(false);
    expect(rangeSql(true, 's', 'e')).toBe('daterange(s, e)');
  });

  it('never makes a timestamp range inclusive', () => {
    expect(inclusiveRange(entity('inclusive', 'timestamptz'), 'start_date', 'end_date')).toBe(
      false,
    );
    expect(rangeSql(false, 's', 'e', true)).toBe('tstzrange(s, e)');
  });
});
