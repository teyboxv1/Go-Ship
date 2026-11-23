import { sql } from 'drizzle-orm';
import { rows, type Db, type Row } from './db';
import type { Operation, Viewer } from './types';

/** Replays the first answer for a repeated request with the same idempotency key. */
export async function replay(
  op: Operation,
  viewer: Viewer,
  tx: Db,
  key: string | undefined,
): Promise<Row | null> {
  if (!op.idempotent || !key) return null;
  const hit = await rows(
    tx,
    sql`select response from idempotency_keys where key = ${key} and operation = ${op.id} and user_id is not distinct from ${viewer.id}::uuid`,
  );
  return (hit[0]?.response as Row | undefined) ?? null;
}

/** Stores the answer so a retry with the same key gets it back instead of a second write. */
export async function remember(
  op: Operation,
  viewer: Viewer,
  tx: Db,
  key: string | undefined,
  out: Row,
) {
  if (op.idempotent && key)
    await rows(
      tx,
      sql`insert into idempotency_keys (key, operation, user_id, response) values (${key}, ${op.id}, ${viewer.id}::uuid, ${JSON.stringify(out)}::jsonb)`,
    );
}
