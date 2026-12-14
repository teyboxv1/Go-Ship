import type { BackendContractContent } from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import { lit } from '../compile/sql';
import { lives, throws } from '../compile/invariants/tap';
import { PGTAP_SHIM } from '../compile/test-shims';
import { fileRole } from '../evidence/files';
import { dbRuleSuite, type DbRuleCase } from './db-rule-suite';

/*
 * C3-F: the SQL gate job of an own-server stack (TypeScript, Laravel). The stack's own migration
 * files, exactly as the pack ships them, in order; then a pgTAP suite: the ledger is at this
 * revision, and every `[INV-n]` database-rule case passes. It runs on Go Ship's throwaway
 * Postgres (PGlite), never on the user's database: it validates Go Ship's generated artifacts,
 * not a deployment. A Laravel app creates `users` and the framework's tables in PHP migrations
 * before Go Ship's (the runtime's users migration, Laravel 13's cache and jobs, Sanctum's tokens),
 * so the gate creates the same tables first: a contract table with one of their names collides.
 */

const LARAVEL_TABLES = `create table if not exists public.users (
  id uuid primary key,
  name varchar(255) not null,
  email varchar(255) not null unique,
  email_verified_at timestamp(0) without time zone,
  password varchar(255) not null,
  remember_token varchar(100),
  created_at timestamp(0) without time zone,
  updated_at timestamp(0) without time zone
);
create table if not exists public.password_reset_tokens (email varchar(255) primary key, token varchar(255) not null, created_at timestamp(0) without time zone);
create table if not exists public.sessions (id varchar(255) primary key, user_id uuid, ip_address varchar(45), user_agent text, payload text not null, last_activity integer not null);
create table if not exists public.cache (key varchar(255) primary key, value text not null, expiration integer not null);
create table if not exists public.cache_locks (key varchar(255) primary key, owner varchar(255) not null, expiration integer not null);
create table if not exists public.jobs (id bigserial primary key, queue varchar(255) not null, payload text not null, attempts smallint not null, reserved_at integer, available_at integer not null, created_at integer not null);
create table if not exists public.job_batches (id varchar(255) primary key, name varchar(255) not null, total_jobs integer not null, pending_jobs integer not null, failed_jobs integer not null, failed_job_ids text not null, options text, cancelled_at integer, created_at integer not null, finished_at integer);
create table if not exists public.failed_jobs (id bigserial primary key, uuid varchar(255) not null unique, connection text not null, queue text not null, payload text not null, exception text not null, failed_at timestamp(0) without time zone not null default current_timestamp);
create table if not exists public.personal_access_tokens (id bigserial primary key, tokenable_type varchar(255) not null, tokenable_id uuid not null, name text not null, token varchar(64) not null unique, abilities text, last_used_at timestamp(0) without time zone, expires_at timestamp(0) without time zone, created_at timestamp(0) without time zone, updated_at timestamp(0) without time zone);`;

export interface GateJob {
  setup: string;
  migration: string;
  tests: string;
}

const tapCase = (c: DbRuleCase) =>
  c.kind === 'throws'
    ? throws(c.sql, c.code ?? '', c.name)
    : c.kind === 'lives'
      ? lives(c.sql, c.name)
      : `select ok((${c.sql}), ${lit(c.name)});`;

/** The SQL migration files of an own-server pack, in the order they run. */
export const serverMigrations = (files: BackendFile[]) =>
  files
    .filter((f) => fileRole(f.path) === 'migration' && f.path.endsWith('.sql'))
    .sort((a, b) => a.path.localeCompare(b.path));

export function serverGateJob(
  c: BackendContractContent,
  stack: 'typescript' | 'laravel',
  files: BackendFile[],
  revision: number,
): GateJob {
  const migrations = serverMigrations(files);
  const suite = dbRuleSuite(c, migrations);
  const users = suite.users.map(
    (id, i) =>
      `(${lit(id)}, ${lit(`User ${i}`)}, ${lit(`goship-${i}@example.test`)}${stack === 'laravel' ? `, ''` : ''})`,
  );
  const t = [
    `select is((select max(revision) from public.goship_revisions), ${revision}, ${lit(`[goship r${revision}] the database is at contract revision ${revision}`)});`,
    ...suite.cases.map(tapCase),
  ];
  return {
    setup: `${PGTAP_SHIM}\n${stack === 'laravel' ? LARAVEL_TABLES : ''}`,
    migration: migrations.map((f) => f.content).join('\n\n'),
    tests: [
      'begin;',
      `select plan(${t.length});`,
      `insert into public.users (id, name, email${stack === 'laravel' ? ', password' : ''}) values ${users.join(', ')};`,
      ...suite.setup,
      ...t,
      'select * from finish();',
      'rollback;',
    ].join('\n'),
  };
}
