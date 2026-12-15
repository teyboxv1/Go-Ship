import type { BackendFile } from '../compile';

/*
 * The database user the running app connects as. It reads and writes the app's rows and nothing
 * else: it owns no table, cannot change the schema, and cannot give anyone a role. The owner's
 * account stays for migrations only.
 */

export const DATABASE_USER_SQL = 'goship/database/app-user.sql';

/** SQL the owner runs after the migrations (again after each new one: it is safe to repeat). */
export const databaseUserFile = (): BackendFile => ({
  path: DATABASE_USER_SQL,
  content: `-- The limited database user the app runs as. Run it as the database owner, after the migrations:
--   psql "<the owner's connection string>" -1 -f ${DATABASE_USER_SQL}
-- Then choose its password (psql asks for it, so it is not written in a file or your history):
--   \\password app_user
-- Safe to run again; run it again after a new migration adds tables.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user login nosuperuser nocreatedb nocreaterole nobypassrls;
  end if;
  execute format('grant connect on database %I to app_user', current_database());
end $$;

revoke create on schema public from public;
grant usage on schema public to app_user;
grant select, insert, update, delete on all tables in schema public to app_user;
grant usage, select on all sequences in schema public to app_user;

-- The app checks these, and only the owner (or the sign-up trigger) changes them.
revoke insert, update, delete on public.goship_revisions, public.user_roles from app_user;
do $$
begin
  if to_regclass('public.tenant_members') is not null then
    revoke insert, update, delete on public.tenant_members from app_user;
  end if;
end $$;
`,
});

/** The README section: which account to use for what, and where the database listens. */
export const databaseUserSection = (migrate: string): string[] => [
  '## Database users',
  `Use two accounts. The owner changes the structure: ${migrate}. The app runs as \`app_user\`, which can read and write rows but cannot change tables or give roles: after the migrations run \`${DATABASE_USER_SQL}\` as the owner, set its password, and put \`app_user\` in the app's \`.env\`. Never run the app as \`postgres\` or another superuser.`,
  "A database on your own computer should listen on that computer only (Docker: `-p 127.0.0.1:5432:5432`, not `-p 5432:5432`). In production use your host's private network or TLS (`?sslmode=require`), and a long random password.",
];
