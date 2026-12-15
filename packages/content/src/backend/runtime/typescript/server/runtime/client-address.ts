import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

/*
 * Whose request is it, for rate limits. Anyone can write an `X-Forwarded-For` header, so it counts
 * only as far as your own proxies wrote it: `TRUSTED_PROXY_HOPS` is how many reverse proxies stand
 * in front of this server (0: none, the connection's own address is used; 1: one host or CDN such
 * as Vercel, Railway, Render or nginx). Set it too high and visitors can forge an address again.
 */

/** Carries the address to Better Auth; a value sent by the visitor is always replaced. */
export const CLIENT_ADDRESS = 'x-goship-client-address';

export function trustedHops(raw = process.env.TRUSTED_PROXY_HOPS): number {
  const n = Number(raw || 0);
  if (!Number.isInteger(n) || n < 0 || n > 10)
    throw new Error('TRUSTED_PROXY_HOPS must be a whole number of proxies (0 when there is none).');
  return n;
}

/** The address the outermost trusted proxy saw; the connection's own address without one. */
export function addressFrom(
  forwarded: string | undefined,
  socket: string | null,
  hops: number,
): string | null {
  if (!hops) return socket;
  const chain = (forwarded ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  // Each trusted proxy appended one entry: count from the right, never from the visitor's side.
  return chain[chain.length - hops] ?? socket;
}

/** The connection's own address (null inside a host that gives none, such as a Next.js route). */
export function socketAddress(c: Context): string | null {
  try {
    return getConnInfo(c).remote.address ?? null;
  } catch {
    return null;
  }
}
