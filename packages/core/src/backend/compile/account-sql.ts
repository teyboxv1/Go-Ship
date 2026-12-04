import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { isAccountTable } from '../ownership';
import type { Identity } from './identity';
import { noExecute } from './helpers-sql';
import { q } from './sql';

/* The account row ("my profile") is created by the database the moment someone signs up. */

const EMAIL = /^(email|email_address)$/;
const NAME = /^(full_name|name|display_name)$/;

/** The sign-up value a profile column is filled from, as SQL on the new user row (`new`). */
function source(f: ContractEntity['fields'][number], supabase: boolean): string | null {
  if (EMAIL.test(f.column)) return 'new.email';
  if (NAME.test(f.column))
    return supabase
      ? `coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name')`
      : 'new.name';
  return null;
}

/**
 * One trigger per account table (`customers.id` = the user's id): signing up inserts the row with
 * the email and name the user gave, so "get my profile" works right away. Every other column of
 * an account table is optional (the user fills it in later), so sign-up can never fail here.
 */
export function accountTriggers(
  c: Pick<BackendContractContent, 'entities'>,
  id: Identity,
): string[] {
  const supabase = id.users === 'auth.users';
  return c.entities.filter(isAccountTable).map((e) => {
    const filled = e.fields
      .filter((f) => f.column !== 'id')
      .map((f) => ({ col: f.column, expr: source(f, supabase) }))
      .filter((x): x is { col: string; expr: string } => !!x.expr);
    const cols = ['id', ...filled.map((x) => x.col)].map(q).join(', ');
    const vals = ['new.id', ...filled.map((x) => x.expr)].join(', ');
    const fn = `${e.table}_from_signup`;
    return [
      `-- ${e.name}: one row per user, created on sign-up.`,
      `create or replace function public.${q(fn)}() returns trigger`,
      `language plpgsql security definer set search_path = '' as $$`,
      `begin`,
      `  insert into public.${q(e.table)} (${cols}) values (${vals}) on conflict (id) do nothing;`,
      `  return new;`,
      `end $$;`,
      noExecute(`public.${q(fn)}()`, supabase),
      `drop trigger if exists ${q(fn)} on ${id.users};`,
      `create trigger ${q(fn)} after insert on ${id.users}`,
      `  for each row execute function public.${q(fn)}();`,
    ].join('\n');
  });
}
