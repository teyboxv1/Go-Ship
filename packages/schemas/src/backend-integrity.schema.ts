import { z } from 'zod';

/* Phase 2: rules the database itself enforces — checks, no-overlap ranges, calculated columns. */

/**
 * A column rule compiled to a CHECK constraint (never raw SQL from the AI):
 * range = min..max (money in minor units) · length = text length limit · in = allowed values ·
 * compare = `column < other` on the same row (e.g. starts_at < ends_at).
 */
export const ColumnCheckSchema = z.object({
  kind: z.enum(['range', 'length', 'in', 'compare']),
  column: z.string(),
  min: z.number().optional(),
  max: z.number().optional(),
  values: z.array(z.string()).optional(),
  op: z.enum(['<', '<=', '>', '>=', '<>']).optional(),
  other: z.string().optional(),
  /** Where it came from: a rule id, `notes`, or `default` (Go Ship's safe text limits). */
  source: z.string(),
});
export type ColumnCheck = z.infer<typeof ColumnCheckSchema>;

/**
 * No two rows of the same resource may overlap in time (a barber, a room, a court):
 * EXCLUDE USING gist (resource WITH =, tstzrange(start, end) WITH &&). Rows whose status is in
 * `ignoreStatuses` (e.g. cancelled) do not block the slot.
 */
export const ExclusionSchema = z.object({
  resource: z.string(),
  start: z.string(),
  end: z.string(),
  statusColumn: z.string().optional(),
  ignoreStatuses: z.array(z.string()).default([]),
  source: z.string(),
});
export type Exclusion = z.infer<typeof ExclusionSchema>;

/**
 * A calculated column, kept correct by the database: `formula` = arithmetic on the same row
 * (stored generated column) · `sum` / `count` = aggregate of a child table (kept in sync by a
 * trigger). Calculated columns are never written by users or functions.
 */
export const DerivedSchema = z.object({
  kind: z.enum(['formula', 'sum', 'count']),
  /** formula: a whitelisted expression over this row's columns, e.g. `floor(total / 100)`. */
  expr: z.string().optional(),
  /** sum/count: the child table entity, its link column to this row, and (sum) the summed column. */
  child: z.string().optional(),
  via: z.string().optional(),
  column: z.string().optional(),
  source: z.string(),
});
export type Derived = z.infer<typeof DerivedSchema>;

/** `status = 'live'` in a query pattern → a partial index for that slice of the table. */
export const QueryWhereSchema = z.object({ column: z.string(), value: z.string() });
