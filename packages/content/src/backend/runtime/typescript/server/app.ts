import { sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { createAuth, type Auth } from './auth';
import contractJson from './contract.json' with { type: 'json' };
import { pending, rules } from './rules';
import { rows, type Db } from './runtime/db';
import { addressFrom, CLIENT_ADDRESS, socketAddress, trustedHops } from './runtime/client-address';
import { operationsRouter, type Env } from './runtime/engine';
import type { RuntimeContract } from './runtime/types';

export const contract = contractJson as unknown as RuntimeContract;

/**
 * The API: Better Auth under /api/auth, the signed-in viewer (with the roles an admin granted) on
 * every request, then every operation of the Backend Contract under /api/v1.
 */
export function createApp(opts: {
  db: Db;
  secret: string;
  baseURL: string;
  trustedOrigins?: string[];
  /** How many reverse proxies stand in front of this server (see runtime/client-address.ts). */
  proxyHops?: number;
  /** Where the connection comes from; tests set it. */
  address?: (c: Context) => string | null;
}) {
  const hops = opts.proxyHops ?? trustedHops();
  const socket = opts.address ?? socketAddress;
  const auth: Auth = createAuth(opts.db, opts);
  const app = new Hono<Env>();
  app.use('*', async (c, next) => {
    c.set('address', addressFrom(c.req.header('x-forwarded-for'), socket(c), hops));
    await next();
  });
  app.on(['GET', 'POST'], '/api/auth/*', (c) => {
    const headers = new Headers(c.req.raw.headers);
    headers.delete(CLIENT_ADDRESS);
    const address = c.get('address');
    if (address) headers.set(CLIENT_ADDRESS, address);
    return auth.handler(new Request(c.req.raw, { headers }));
  });
  // The database must be at this contract's revision (its Go Ship ledger): never serve one revision's
  // rules over another revision's tables. Checked until it matches once, then remembered.
  let ready = false;
  app.use('/api/v1/*', async (c, next) => {
    if (!ready) {
      const at = await rows(opts.db, sql`select max(revision) as r from goship_revisions`).catch(
        () => [],
      );
      ready = Number(at[0]?.r) === contract.revision;
      if (!ready)
        return c.json(
          {
            error: 'schema_mismatch',
            message: `The database is not at revision ${contract.revision} of this backend. Apply the migrations, or deploy the server code of the database's revision.`,
          },
          503,
        );
    }
    await next();
  });
  app.use('/api/v1/*', async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    const id = session?.user.id ?? null;
    const granted = id
      ? await rows(opts.db, sql`select role from user_roles where user_id = ${id}::uuid`)
      : [];
    c.set('viewer', { id, roles: new Set(granted.map((r) => String(r.role))) });
    await next();
  });
  app.get('/api/health', (c) => c.json({ ok: true }));
  app.route('/', operationsRouter(contract, opts.db, rules, pending));
  return { app, auth };
}
