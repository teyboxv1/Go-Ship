import { Hono, type Context } from 'hono';
import type { Rule } from '../rules/types';
import type { Db } from './db';
import { HttpError, toResponse } from './errors';
import { create, remove, transition, update, type Ctx } from './handlers';
import { list } from './list';
import { visible } from './visible';
import { hasOperationRole } from './policy';
import { limited } from './rate-limit';
import type { RuntimeContract, Viewer } from './types';

export type Env = { Variables: { viewer: Viewer; address: string | null } };

/**
 * Every operation of the Backend Contract as an HTTP route: sign-in and role checks, rate limits,
 * then the list / create / status move / update handler. Errors become short codes, never raw
 * database text. Server-only operations need the internal secret header.
 */
export function operationsRouter(
  c: RuntimeContract,
  db: Db,
  rules: Record<string, Rule>,
  /** Operations whose rule file is not done yet (server/rules/index.ts). */
  pending: ReadonlySet<string> = new Set(),
) {
  const app = new Hono<Env>();
  for (const op of c.operations) {
    const e = c.entities[op.entity];
    if (!e) continue;
    const handler = async (ctx: Context<Env>) => {
      try {
        const viewer = ctx.get('viewer');
        if (op.exposure === 'internal') {
          const secret = process.env.INTERNAL_SECRET;
          if (!secret || ctx.req.header('x-internal-secret') !== secret)
            throw new HttpError(403, 'not_allowed', 'Server only.');
        } else if (op.exposure === 'authenticated' && !viewer.id) {
          throw new HttpError(401, 'sign_in', 'Sign in first.');
        }
        if (!hasOperationRole(op, viewer))
          throw new HttpError(
            403,
            'not_allowed',
            'Only ' + op.roles.join(' or ') + ' can do this.',
          );
        // V1: an operation never runs without the critical rules its own code must enforce.
        if (op.requires?.length && pending.has(op.id))
          throw new HttpError(
            501,
            'needs_implementation',
            'This action is not available yet: its rules (' +
              op.requires.join(', ') +
              ') are not implemented.',
          );
        const visitor = viewer.id ?? ctx.get('address') ?? 'guest';
        const wait = limited(op, visitor);
        if (wait) {
          ctx.header('Retry-After', String(wait));
          throw new HttpError(429, 'too_many_requests', 'Too many requests. Try again soon.');
        }
        const x: Ctx = { c, db, rules, op, e, viewer };
        const show = async (v: unknown) =>
          (await visible(c, db, op, viewer, v)) as Record<string, unknown>;
        if (op.kind === 'list') return ctx.json(await show(await list(x, ctx.req.query())));
        const body: unknown = await ctx.req.json().catch(() => ({}));
        if (op.kind === 'create')
          return ctx.json(
            await show(await create(x, body, ctx.req.header('idempotency-key'))),
            201,
          );
        if (op.kind === 'transition')
          return ctx.json(await show(await transition(x, ctx.req.param('id') ?? '', body)));
        if (op.kind === 'delete')
          return ctx.json(await show(await remove(x, ctx.req.param('id') ?? '', body)));
        return ctx.json(await show(await update(x, ctx.req.param('id') ?? '', body)));
      } catch (err) {
        const r = toResponse(err);
        return ctx.json(r.body, r.status as 400);
      }
    };
    if (op.method === 'GET') app.get(op.path, handler);
    else app.post(op.path, handler);
  }
  return app;
}
