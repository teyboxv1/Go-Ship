import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { contract, createApp } from '../server/app';
import { rows } from '../server/runtime/db';
import { addressFrom } from '../server/runtime/client-address';
import { call, ORIGIN, SECRET, signUp, type setup } from './helpers';

/*
 * New accounts and sign-in safety: a new account gets exactly the roles the project owner decided,
 * whatever the request asks for, and repeated sign-in tries are refused even when the visitor
 * changes the address it claims.
 */

type Ctx = Awaited<ReturnType<typeof setup>>;

const signIn = (app: Ctx['app'], email: string, forwarded: string) =>
  app.request(ORIGIN + '/api/auth/sign-in/email', {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'content-type': 'application/json',
      'x-forwarded-for': forwarded,
      'x-goship-client-address': forwarded,
    },
    body: JSON.stringify({ email, password: 'wrong-password-1' }),
  });

export function accountCases(ctx: () => Ctx) {
  const given = [...(contract.signUpRoles ?? [])].sort();
  describe('new accounts', () => {
    it('a new account gets exactly the roles sign-up gives, whatever it asks for', async () => {
      const every = Object.keys(contract.roles);
      const user = await signUp(ctx().app, 'new-account@example.test', true, {
        role: 'admin',
        roles: every,
        user_roles: every,
      }).catch(() => signUp(ctx().app, 'new-account@example.test', true));
      const got = await rows(
        ctx().db,
        sql`select role from user_roles where user_id = ${user.id}::uuid order by role`,
      );
      expect(got.map((r) => String(r.role)).sort()).toEqual(given);
    });

    for (const op of contract.operations.filter(
      (o) =>
        o.kind === 'list' &&
        o.exposure === 'authenticated' &&
        !o.requires?.length &&
        o.checkRoles &&
        o.roles.some((r) => given.includes(r)),
    ))
      it('a new account can use ' + op.id + ' right away', async () => {
        const email = 'first-' + op.id.toLowerCase() + '@example.test';
        const user = await signUp(ctx().app, email, true);
        const r = await call(ctx().app, 'GET', op.path, { cookie: user.cookie });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
      });
  });

  describe('sign-in limits', () => {
    // Each try hashes a password (slow by design), so these cases get their own time limit.
    it('repeated tries are refused (429), also when the visitor changes the address it claims', async () => {
      const { app } = createApp({
        db: ctx().db,
        secret: SECRET,
        baseURL: ORIGIN,
        proxyHops: 0,
        address: () => '203.0.113.7',
      });
      const seen: number[] = [];
      for (let i = 0; i < 14; i++)
        seen.push((await signIn(app, 'nobody@example.test', `198.51.100.${i}`)).status);
      expect(seen[0]).not.toBe(429);
      expect(seen.at(-1)).toBe(429);
    }, 60_000);

    it('one visitor reaching the limit does not lock out another', async () => {
      let from = '203.0.113.8';
      const { app } = createApp({
        db: ctx().db,
        secret: SECRET,
        baseURL: ORIGIN,
        proxyHops: 0,
        address: () => from,
      });
      for (let i = 0; i < 14; i++) await signIn(app, 'nobody@example.test', '');
      from = '203.0.113.9';
      expect((await signIn(app, 'nobody@example.test', '')).status).not.toBe(429);
    }, 60_000);

    it('a forwarded address counts only as far as your own proxies wrote it', () => {
      expect(addressFrom('1.1.1.1', '10.0.0.1', 0)).toBe('10.0.0.1');
      expect(addressFrom('6.6.6.6, 1.1.1.1', '10.0.0.1', 1)).toBe('1.1.1.1');
      expect(addressFrom(undefined, '10.0.0.1', 1)).toBe('10.0.0.1');
    });
  });
}
