import type { ContractEntity } from '@go-ship/schemas';

/*
 * V1 (C5): the range a no-overlap constraint compares. `tstzrange(date, date)` casts through the
 * session time zone, so Postgres refuses it in an index ("functions in index expression must be
 * marked IMMUTABLE"); date columns use `daterange`. Ranges are half-open (a stay's checkout day is
 * the next guest's check-in), unless the dates are inclusive: the end day is booked too.
 */

/** True when the range's start column is a date (not a timestamp). */
export const dateRange = (e: Pick<ContractEntity, 'fields'>, start: string) =>
  e.fields.find((f) => f.column === start)?.type === 'date';

/** Date columns whose notes say the end day is part of the range ("inclusive"). */
export const inclusiveRange = (e: Pick<ContractEntity, 'fields'>, start: string, end: string) =>
  dateRange(e, start) &&
  e.fields.some((f) => (f.column === end || f.column === start) && /\binclusive\b/i.test(f.notes));

/** `daterange(s, e)` (`'[]'` when inclusive) or `tstzrange(s, e)`, from quoted operands. */
export const rangeSql = (dates: boolean, start: string, end: string, inclusive = false) =>
  `${dates ? 'daterange' : 'tstzrange'}(${start}, ${end}${dates && inclusive ? ", '[]'" : ''})`;
