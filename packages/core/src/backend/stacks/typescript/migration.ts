import type { BackendContractContent } from '@go-ship/schemas';
import { OWN_SERVER_IDENTITY } from '../../compile/identity';
import { signUpRolesSql } from '../../compile/sign-up-sql';
import { schemaSql } from '../../compile/sql';
import type { StackSql } from '../../migrate/types';
import { SERVER_SQL, tenantMembersSql, tenantTable } from '../own-server-sql';

/**
 * Sign-in tables Better Auth uses, created by us with uuid ids so every owner column can be a real
 * foreign key to `users(id)` (Better Auth is told to generate uuids).
 */
const AUTH_SQL = `-- Sign-in (Better Auth): users, sessions, accounts, verifications.
create table if not exists public.users (
  id uuid primary key,
  name text not null check (char_length(name) <= 200),
  email text not null check (char_length(email) <= 320),
  email_verified boolean not null default false,
  image text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists users_email_lower_key on public.users (lower(email));
create table if not exists public.sessions (
  id uuid primary key,
  expires_at timestamptz not null,
  token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  user_id uuid not null references public.users(id) on delete cascade
);
create table if not exists public.accounts (
  id uuid primary key,
  account_id text not null,
  provider_id text not null,
  user_id uuid not null references public.users(id) on delete cascade,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.verifications (
  id uuid primary key,
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);`;

/**
 * The SQL of one revision of a TypeScript backend: sign-in tables, then the shared Postgres core
 * (tables, keys, checks, no-overlap rules, calculated columns, triggers, indexes) pointing at the
 * app's own `users` table, then roles, membership and idempotency. Every statement re-runnable;
 * the versioned migrations (C1 checkpoint C) wrap it.
 */
export function typescriptSql(c: BackendContractContent): string {
  const tenant = tenantTable(c);
  return [
    AUTH_SQL,
    schemaSql(c, OWN_SERVER_IDENTITY),
    SERVER_SQL,
    ...(c.signUp ? [signUpRolesSql(c, OWN_SERVER_IDENTITY)] : []),
    ...(tenant ? [tenantMembersSql(tenant)] : []),
  ].join('\n\n');
}

/** Authorization is the server runtime's: the database has no policy, grant or function of Go Ship's. */
export const TYPESCRIPT_SQL: StackSql = {
  stack: 'typescript',
  identity: OWN_SERVER_IDENTITY,
  full: typescriptSql,
  structure: typescriptSql,
};
