import type { Operation } from '@go-ship/schemas';
import { lit } from './sql';

/** An idempotent RPC replays its saved answer for a repeated key, and saves the first one. */
export function idempotencyLines(op: Operation): { idem: string[]; save: string[] } {
  if (!op.idempotent) return { idem: [], save: [] };
  return {
    idem: [
      `  if idempotency_key is not null then`,
      `    select response into result from public.idempotency_keys`,
      `     where key = idempotency_key and operation = ${lit(op.id)} and user_id is not distinct from auth.uid();`,
      `    if found then return result; end if;`,
      `  end if;`,
    ],
    save: [
      `  if idempotency_key is not null then`,
      `    insert into public.idempotency_keys (key, operation, user_id, response)`,
      `    values (idempotency_key, ${lit(op.id)}, auth.uid(), result);`,
      `  end if;`,
    ],
  };
}
