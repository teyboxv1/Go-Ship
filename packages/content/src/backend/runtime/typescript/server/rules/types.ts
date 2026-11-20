import type { Db } from '../runtime/db';
import type { Operation, Viewer } from '../runtime/types';

/**
 * A business rule runs inside the operation's transaction, before the write. It may read the
 * database, change `values` (e.g. compute a total from database prices) or throw an HttpError.
 */
export interface RuleContext {
  tx: Db;
  viewer: Viewer;
  /** The validated request body. */
  input: Record<string, unknown>;
  /** Column values about to be written (inputs, owner, snapshots). */
  values: Record<string, unknown>;
  /** The row id for status moves and updates (null when creating). */
  id: string | null;
  operation: Operation;
}

export type Rule = (ctx: RuleContext) => Promise<void>;
