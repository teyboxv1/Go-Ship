import { DomainError } from '@go-ship/core';
import { SignInInputSchema, type User } from '@go-ship/schemas';
import { randomBytes } from 'node:crypto';
import type { ServiceContext } from './context';
import { parseInput } from './shared';

const SESSION_DAYS = 30;

/** Prototype sign-in (email + name, no password). Creates the user on first sign-in. */
export function signIn(
  ctx: ServiceContext,
  raw: unknown,
): { user: User; token: string; expiresAt: string } {
  const input = parseInput(SignInInputSchema, raw);
  const user = ensureUser(ctx, input.email, input.name);
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.parse(ctx.now()) + SESSION_DAYS * 86_400_000).toISOString();
  ctx.repos.users.createSession(token, user.id, expiresAt);
  return { user, token, expiresAt };
}

export function ensureUser(ctx: ServiceContext, email: string, name: string): User {
  const existing = ctx.repos.users.byEmail(email);
  if (existing) return existing;
  const user: User = {
    id: ctx.ids.next('usr'),
    email: email.toLowerCase(),
    name,
    createdAt: ctx.now(),
  };
  ctx.repos.users.insert(user);
  return user;
}

export const userForSession = (ctx: ServiceContext, token: string | undefined): User | null =>
  token ? ctx.repos.users.bySession(token, ctx.now()) : null;

export function requireUser(ctx: ServiceContext, token: string | undefined): User {
  const user = userForSession(ctx, token);
  if (!user) throw new DomainError('UNAUTHORIZED', 'Please sign in to continue');
  return user;
}

export const signOut = (ctx: ServiceContext, token: string) => ctx.repos.users.deleteSession(token);
