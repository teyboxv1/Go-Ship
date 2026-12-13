import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { contract, createApp } from '../server/app';
import { ident, rows, type Db, type Row } from '../server/runtime/db';
import { targetsOf } from '../server/runtime/moves';
import type { Column, Entity, Operation } from '../server/runtime/types';

export const ORIGIN = 'http://localhost:3000';
export const SECRET = 'test-secret-'.padEnd(48, 'x');
const MIGRATIONS = join(import.meta.dirname, '..', 'server', 'db', 'migrations');

/**
 * A fresh database with the migration applied, and the API on top. PGlite (Postgres in memory) by
 * default; set TEST_DATABASE_URL to run on a real Postgres — its database name must contain "test",
 * because the schema is wiped first.
 */
export async function setup() {
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const sqlText = files.map((f) => readFileSync(join(MIGRATIONS, f), 'utf8'));
  const url = process.env.TEST_DATABASE_URL;
  let db: Db;
  let close: () => Promise<void>;
  if (url) {
    if (!/test/i.test(new URL(url).pathname))
      throw new Error('TEST_DATABASE_URL must point to a test database');
    const client = postgres(url, { max: 1, onnotice: () => {} });
    await client.unsafe('drop schema if exists public cascade; create schema public;');
    for (const s of sqlText) await client.unsafe(s);
    db = drizzlePostgres(client) as unknown as Db;
    close = () => client.end();
  } else {
    const pg = await PGlite.create({ extensions: { btree_gist } });
    for (const s of sqlText) await pg.exec(s);
    db = drizzlePglite(pg) as unknown as Db;
    close = () => pg.close();
  }
  const { app } = createApp({ db, secret: SECRET, baseURL: ORIGIN });
  return { app, db, close };
}

type App = Awaited<ReturnType<typeof setup>>['app'];

/**
 * C3-D1: a move with several targets needs the request to name one. The generic cases do not know
 * about targets, so they get the first declared one, explicitly; a case that sets `to` itself (even
 * to undefined, to leave it out) is sent as it is.
 */
function withTarget(method: string, path: string, body: unknown) {
  if (method !== 'POST' || (body !== undefined && (typeof body !== 'object' || body === null)))
    return body;
  if (body && 'to' in body) return body;
  const op = contract.operations.find(
    (o) =>
      o.kind === 'transition' &&
      new RegExp(`^${o.path.replace(':id', '[^/?]+')}([?]|$)`).test(path),
  );
  const targets = op ? targetsOf(op) : [];
  return targets.length > 1 ? { ...(body as Row | undefined), to: targets[0] } : body;
}

export async function call(
  app: App,
  method: string,
  path: string,
  opts: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  opts = { ...opts, body: withTarget(method, path, opts.body) };
  const res = await app.request(ORIGIN + path, {
    method,
    headers: {
      origin: ORIGIN,
      'content-type': 'application/json',
      ...(opts.cookie ? { cookie: opts.cookie } : {}),
      ...opts.headers,
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: parseBody(text) as Row & { items?: Row[] } };
}

/** JSON bodies as objects; a plain-text answer (an unknown route's "404 Not Found") as null. */
function parseBody(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** Signs a user up and returns their id and session cookie. */
export async function signUp(app: App, email: string) {
  const res = await app.request(ORIGIN + '/api/auth/sign-up/email', {
    method: 'POST',
    headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'test-password-123', name: email.split('@')[0] }),
  });
  if (res.status !== 200) throw new Error('sign-up failed: ' + (await res.text()));
  const body = (await res.json()) as { user: { id: string } };
  return { id: body.user.id, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0]! };
}

export const grantRole = (db: Db, userId: string, role: string) =>
  rows(db, sql`insert into user_roles (user_id, role) values (${userId}::uuid, ${role})`);

const isEnd = (e: Entity, col: Column) =>
  /(^|_)(end|ends|until|finish|to|checkout|return)(_|$)/.test(col.column) ||
  e.checks.some((k) => k.kind === 'compare' && k.other === col.column);

/** A value that passes the column's type and checks (dates of a range end later than starts). */
export function validValue(e: Entity, col: Column, n = 0): unknown {
  const allowed = e.checks.find((k) => k.kind === 'in' && k.column === col.column)?.values?.[0];
  if (allowed) return allowed;
  const range = e.checks.find((k) => k.kind === 'range' && k.column === col.column);
  const num = (base: number) => Math.max(Math.min(base, range?.max ?? base), range?.min ?? base);
  const day = String(10 + (n % 18)).padStart(2, '0');
  switch (col.type) {
    case 'int':
      return num(1);
    case 'numeric':
      return num(1);
    case 'money':
      return num(1000);
    case 'bool':
      return false;
    case 'date':
      return isEnd(e, col) ? '2031-06-' + day : '2031-05-' + day;
    case 'timestamptz':
      return isEnd(e, col) ? '2031-05-' + day + 'T11:00:00Z' : '2031-05-' + day + 'T10:00:00Z';
    case 'enum':
      return col.enumValues?.[0] ?? null;
    case 'jsonb':
      return [];
    default:
      return /email/.test(col.column)
        ? 'u' + n + '@example.test'
        : (col.field + ' ' + n).slice(0, 30);
  }
}

/** A contract value (`'true'`) as the column's type. */
const typed = (e: Entity, column: string, v: unknown) => {
  const type = e.columns.find((c) => c.column === column)?.type;
  if (type === 'bool') return v === true || v === 'true';
  return type === 'int' || type === 'money' || type === 'numeric' ? Number(v) : v;
};

/**
 * Column values that put a new row in the slice signed-in users read (`published = true`), so
 * a create may copy from it; `{}` when they read whole rows or their own. `hidden` gives a row
 * outside that slice instead (only for a slice of one yes/no column), or null.
 */
export function readSlice(entity: string, hidden = false): Row | null {
  const e = contract.entities[entity]!;
  const reads = contract.policies.filter(
    (p) => p.entity === entity && p.action === 'read' && p.role !== 'anon',
  );
  const where = reads[0]?.where ?? [];
  if (!reads.length || reads.some((p) => p.condition !== 'all' || !p.where?.length))
    return hidden ? null : {};
  if (!hidden) return Object.fromEntries(where.map((w) => [w.column, typed(e, w.column, w.value)]));
  const flag = where.length === 1 ? where[0]! : null;
  const bool = flag && e.columns.find((c) => c.column === flag.column)?.type === 'bool';
  return flag && bool ? { [flag.column]: !typed(e, flag.column, flag.value) } : null;
}

/**
 * C2 remediation: the values that put a row in what guests may read (`published = true`) and in
 * what the list shows (its fixed filter); null when guests read nothing of the table.
 */
export function guestSlice(op: Operation): Row | null {
  const e = contract.entities[op.entity]!;
  const open = contract.policies.find(
    (p) =>
      p.entity === op.entity && p.action === 'read' && p.role === 'anon' && p.condition === 'all',
  );
  if (!open) return null;
  const where = [...open.where, ...(op.query?.where ?? [])];
  return Object.fromEntries(where.map((w) => [w.column, typed(e, w.column, w.value)]));
}

/**
 * C2 remediation: the values that put a row in what every signed-in user reads, role or not (a
 * policy Go Ship does not role-check), and in what the list shows; null when there is none.
 */
export function signedInSlice(op: Operation): Row | null {
  const e = contract.entities[op.entity]!;
  const open = contract.policies.find(
    (p) =>
      p.entity === op.entity &&
      p.action === 'read' &&
      p.role !== 'anon' &&
      !p.checked &&
      p.condition === 'all',
  );
  if (!open) return null;
  const where = [...open.where, ...(op.query?.where ?? [])];
  return Object.fromEntries(where.map((w) => [w.column, typed(e, w.column, w.value)]));
}

/**
 * C2 remediation: the column naming a row's shop: its tenant column, or its own id when the row
 * is the shop itself (a store). Null for rows whose shop is reached through a link.
 */
export function tenantKey(e: Entity): string | null {
  const sql = e.tenantSql ?? '';
  if (e.tenantColumn && sql.startsWith(`"${e.table}"."${e.tenantColumn}" in (select tenant_id`))
    return e.tenantColumn;
  return sql.startsWith(`"${e.table}".id in (select tenant_id`) ||
    sql.startsWith(`"${e.table}"."id" in (select tenant_id`)
    ? 'id'
    : null;
}

/**
 * C2 remediation: a server-only column a change (update or status move) must never take from the
 * request, with a value the request forges for it (never the value the seeded row starts with, nor
 * the move's target); null when there is none to forge.
 */
export const FORGED_UUID = '00000000-0000-0000-0000-0000000000f0';
export function forgedField(op: Operation, start: Row) {
  const e = contract.entities[op.entity]!;
  const col = e.columns.find(
    (c) => c.serverOnly && c.column !== 'id' && !op.inputs.some((i) => i.column === c.column),
  );
  if (!col || !['enum', 'uuid', 'text'].includes(col.type)) return null;
  const current = start[col.column] ?? (col.nullable ? undefined : validValue(e, col));
  const to = op.transitions[0]?.to;
  const value =
    col.type === 'enum'
      ? (col.enumValues ?? []).find((v) => v !== current && v !== to)
      : col.type === 'uuid'
        ? FORGED_UUID
        : 'forged value';
  return value === undefined ? null : { col, value };
}

/**
 * C2-D: references an operation sets that its write policies do not check, each with a row the
 * caller may not read (outside a published slice, or another user's or shop's row: `other`).
 * None for a table whose every row the caller reads.
 */
export function hiddenLinks(op: Operation) {
  return op.links.flatMap((l) => {
    const slice = readSlice(l.target, true);
    const reads = contract.policies.filter(
      (p) => p.entity === l.target && p.action === 'read' && p.role !== 'anon',
    );
    const scoped =
      reads.length > 0 && reads.every((p) => p.condition === 'own' || p.condition === 'tenant');
    const n = op.nested.find((x) => x.entity === l.entity);
    const part =
      l.entity === op.entity
        ? { inputs: op.inputs, list: null }
        : n
          ? { inputs: n.inputs, list: n.key }
          : null;
    const key = part?.inputs.find((i) => i.column === l.column)?.key;
    if ((!slice && !scoped) || !part || !key) return [];
    return [{ key, list: part.list, target: l.target, outside: slice ?? {}, other: !slice }];
  });
}

let counter = 0;

/** Inserts a valid row (parents first), owned by `owner` when the table has owners. */
export async function seed(
  db: Db,
  entity: string,
  owner: string | null,
  over: Row = {},
): Promise<Row> {
  const e = contract.entities[entity]!;
  // A profile row's id is the user's id: one per user.
  if (e.ownerColumn === 'id' && owner) {
    const existing = await rows(db, sql`select * from ${ident(e.table)} where id = ${owner}::uuid`);
    if (existing[0]) return existing[0];
  }
  const n = ++counter;
  const values: Row = {};
  for (const col of e.columns) {
    if (col.column === 'id' || col.derived || col.column in over) continue;
    if (col.column === e.ownerColumn) values[col.column] = owner;
    else if (col.type === 'ref' && col.ref)
      values[col.column] = (await seed(db, col.ref, owner)).id;
    else if (col.type === 'uuid') values[col.column] = owner;
    else if (!col.nullable) values[col.column] = validValue(e, col, n);
  }
  Object.assign(values, over);
  if (e.owner === 'self' && e.ownerColumn === 'id') values.id = owner;
  const cols = Object.keys(values);
  const out = await rows(
    db,
    sql`insert into ${ident(e.table)} (${sql.join(cols.map(ident), sql`, `)}) values (${sql.join(
      cols.map((k) =>
        Array.isArray(values[k]) ? sql`${JSON.stringify(values[k])}::jsonb` : sql`${values[k]}`,
      ),
      sql`, `,
    )}) returning *`,
  );
  return out[0]!;
}
