import type { BackendContractContent } from '@go-ship/schemas';
import { noExecute } from './helpers-sql';
import type { Identity } from './identity';
import { lit } from './sql';

const FN = 'goship_sign_up_roles';

/**
 * The owner's registration policy, in the database: the roles a new account gets are written in
 * the same transaction as the account, from this fixed list. Nothing in the request can add one,
 * and no API caller may write `user_roles`. An empty decision removes the trigger.
 */
export function signUpRolesSql(c: Pick<BackendContractContent, 'signUp'>, id: Identity): string {
  if (!c.signUp) return '';
  const supabase = id.users === 'auth.users';
  const drop = `drop trigger if exists ${FN} on ${id.users};`;
  if (!c.signUp.roles.length)
    return ['-- Sign-up gives no role (decided by the project owner).', drop].join('\n');
  return [
    `-- Roles every new account gets (decided by the project owner in revision ${c.signUp.revision}).`,
    `create or replace function public.${FN}() returns trigger`,
    `language plpgsql security definer set search_path = '' as $$`,
    'begin',
    // A Supabase anonymous session is a visitor, not a registered account.
    ...(supabase
      ? [`  if coalesce(to_jsonb(new)->>'is_anonymous', 'false') = 'true' then return new; end if;`]
      : []),
    `  insert into public.user_roles (user_id, role)`,
    `    values ${c.signUp.roles.map((r) => `(new.id, ${lit(r)})`).join(', ')} on conflict do nothing;`,
    '  return new;',
    'end $$;',
    noExecute(`public.${FN}()`, supabase),
    drop,
    `create trigger ${FN} after insert on ${id.users}`,
    `  for each row execute function public.${FN}();`,
  ].join('\n');
}
