import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { createAuth, type Auth } from './auth';
import contractJson from './contract.json' with { type: 'json' };
import { rules } from './rules';
import { rows, type Db } from './runtime/db';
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
}) {
  const auth: Auth = createAuth(opts.db, opts);
  const app = new Hono<Env>();
  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));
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
  app.route('/', operationsRouter(contract, opts.db, rules));
  return { app, auth };
}
