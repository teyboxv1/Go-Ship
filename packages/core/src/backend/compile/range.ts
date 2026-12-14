import type { ContractEntity } from '@go-ship/schemas';

/*
 * V1 (C5): the range a no-overlap constraint compares. `tstzrange(date, date)` casts through the
 * session time zone, so Postgres refuses it in an index ("functions in index expression must be
 * marked IMMUTABLE"); date columns use `daterange`. Both are half-open, as before.
 */

/** True when the range's start column is a date (not a timestamp). */
export const dateRange = (e: Pick<ContractEntity, 'fields'>, start: string) =>
  e.fields.find((f) => f.column === start)?.type === 'date';

/** `daterange(s, e)` or `tstzrange(s, e)`, from already-quoted operands. */
export const rangeSql = (dates: boolean, start: string, end: string) =>
  `${dates ? 'daterange' : 'tstzrange'}(${start}, ${end})`;
