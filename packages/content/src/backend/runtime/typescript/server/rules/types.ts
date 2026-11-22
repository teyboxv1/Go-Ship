import type { SQL } from 'drizzle-orm';
import type { Db } from '../runtime/db';
import type { Operation, Viewer } from '../runtime/types';

/**
 * A business rule runs inside the operation's transaction, before the write. It may read the
 * database, change `values` (e.g. compute a total from database prices) or throw an HttpError.
 * On a list it runs before the query: push SQL conditions to `where` (`sql\`starts_at <= now()\``);
 * `input` is then the query string.
 */
export interface RuleContext {
  tx: Db;
  viewer: Viewer;
  /** The validated request body. */
  input: Record<string, unknown>;
  /** Column values about to be written (inputs, owner, snapshots). */
  values: Record<string, unknown>;
  /**
   * Values of the rows written with it, by request key (an order's `items`, one entry per line;
   * a delivery `address`, one entry). Set columns here too (a line's price from the database).
   */
  nested: Record<string, Record<string, unknown>[]>;
  /** Lists only: extra conditions every returned row must meet. */
  where: SQL[];
  /** The row id for status moves and updates (null when creating). */
  id: string | null;
  operation: Operation;
}

export type Rule = (ctx: RuleContext) => Promise<void>;
