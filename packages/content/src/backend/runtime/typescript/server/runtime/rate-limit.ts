import type { Operation } from './types';

/** Requests per minute per visitor, by kind of operation (sign-in is limited by Better Auth). */
const LIMITS: Record<Operation['rateClass'], number> = {
  auth: 10,
  write: 30,
  search: 60,
  default: 120,
};

const hits = new Map<string, { count: number; reset: number }>();

/**
 * A simple fixed-window limiter in memory: fine for one server. With several servers, replace it
 * with a shared store (Redis/Upstash) — same function, same limits. Returns seconds to wait, or 0.
 */
export function limited(op: Operation, visitor: string, now = Date.now()): number {
  const key = op.rateClass + ':' + visitor;
  const slot = hits.get(key);
  if (!slot || slot.reset <= now) {
    hits.set(key, { count: 1, reset: now + 60_000 });
    return 0;
  }
  slot.count += 1;
  return slot.count > LIMITS[op.rateClass] ? Math.ceil((slot.reset - now) / 1000) : 0;
}
