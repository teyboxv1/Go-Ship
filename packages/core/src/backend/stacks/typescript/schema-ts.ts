import type { BackendContractContent, ContractEntity, ContractField } from '@go-ship/schemas';
import { camel } from '../../names';
import { tenantTable } from '../own-server-sql';
import { ownsItself } from '../../resolve';

/** JS name of a table's Drizzle object: `order_lines` → `orderLines`. */
export const tableVar = (e: ContractEntity) => camel(e.table);
const str = (s: string) => JSON.stringify(s);

function column(e: ContractEntity, f: ContractField): string {
  const n = str(f.column);
  if (f.column === 'id')
    return ownsItself(e) ? `uuid(${n}).primaryKey()` : `uuid(${n}).primaryKey().defaultRandom()`;
  if (f.derived?.kind === 'formula')
    return `${base(f, n)}.generatedAlwaysAs(sql.raw(${str(f.derived.expr ?? '0')}))`;
  if (f.derived) return `${base(f, n)}.notNull().default(0)`;
  let col = base(f, n);
  if (!f.nullable) col += '.notNull()';
  if (f.type === 'enum' && f.enumValues?.length && !f.nullable)
    col += `.default(${str(f.enumValues[0]!)})`;
  if (f.type === 'bool' && !f.nullable) col += '.default(false)';
  return col;
}

function base(f: ContractField, n: string): string {
  switch (f.type) {
    case 'uuid':
    case 'ref':
      return `uuid(${n})`;
    case 'int':
      return `integer(${n})`;
    case 'numeric':
      return `numeric(${n}, { mode: 'number' })`;
    case 'money':
      return `bigint(${n}, { mode: 'number' })`;
    case 'bool':
      return `boolean(${n})`;
    case 'date':
      return `date(${n})`;
    case 'timestamptz':
      return `timestamp(${n}, { withTimezone: true })`;
    case 'jsonb':
      return `jsonb(${n})`;
    default:
      return `text(${n})`;
  }
}

const AUTH_TABLES = `export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: uuid('user_id').notNull(),
});
export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: uuid('user_id').notNull(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
export const verifications = pgTable('verifications', {
  id: uuid('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
export const userRoles = pgTable('user_roles', {
  userId: uuid('user_id').notNull(),
  role: text('role').notNull(),
});
export const idempotencyKeys = pgTable('idempotency_keys', {
  key: text('key').notNull(),
  operation: text('operation').notNull(),
  userId: uuid('user_id'),
  response: jsonb('response').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});`;

/**
 * `server/db/schema.ts`: typed Drizzle tables for the same database the migration creates
 * (the migration is the source of truth for constraints; this file is for typed queries).
 * Calculated columns are read-only here, so code can never write them.
 */
export function drizzleSchema(c: BackendContractContent): string {
  const tenant = tenantTable(c);
  const tables = c.entities.map((e) => {
    const cols = e.fields.map((f) => `  ${camel(f.column)}: ${column(e, f)},`);
    if (e.audit && !e.fields.some((f) => f.column === 'created_at'))
      cols.push(
        `  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),`,
      );
    if (e.audit && !e.fields.some((f) => f.column === 'updated_at'))
      cols.push(
        `  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),`,
      );
    return `/** ${e.description || e.name} */\nexport const ${tableVar(e)} = pgTable(${str(e.table)}, {\n${cols.join('\n')}\n});`;
  });
  const body = [
    AUTH_TABLES,
    ...(tenant
      ? [
          `export const tenantMembers = pgTable('tenant_members', {\n  tenantId: uuid('tenant_id').notNull(),\n  userId: uuid('user_id').notNull(),\n});`,
        ]
      : []),
    '',
    ...tables,
    '',
    `/** Every app table by entity name, for generic routes and tests. */\nexport const tables = {\n${c.entities.map((e) => `  ${str(e.name)}: ${tableVar(e)},`).join('\n')}\n} as const;`,
    '',
  ].join('\n');
  // Import only the column helpers this app uses, so the app's own linter stays clean.
  const used = PG_HELPERS.filter((h) => new RegExp(`\\b${h}\\(`).test(body));
  return [
    '// Generated by Go Ship from the Backend Contract — regenerate instead of editing.',
    ...(/\bsql\./.test(body) ? ["import { sql } from 'drizzle-orm';"] : []),
    `import { ${used.join(', ')} } from 'drizzle-orm/pg-core';`,
    '',
    body,
  ].join('\n');
}

const PG_HELPERS = [
  'bigint',
  'boolean',
  'date',
  'integer',
  'jsonb',
  'numeric',
  'pgTable',
  'text',
  'timestamp',
  'uuid',
] as const;
