/*
 * C2-D mutation operators: each weakens a generated Supabase migration the way a careless edit,
 * an old compiler or a hand-written "fix" would. The generated security tests must fail on each
 * (a killed mutant). Test-only.
 */

export interface Mutation {
  id: string;
  what: string;
  apply(sql: string): string;
}

const sub = (re: RegExp, to: string) => (sql: string) => sql.replace(re, to);
const all =
  (...fs: ((s: string) => string)[]) =>
  (sql: string) =>
    fs.reduce((s, f) => f(s), sql);

/** A `raise` of a guard: `if <cond> then\n raise exception '<prefix>…` made unreachable. */
const unreachable = (prefix: string) =>
  sub(new RegExp(`if [^\\n]* then(\\n\\s*raise exception '${prefix})`, 'g'), 'if false then$1');

export const MUTATIONS: Mutation[] = [
  {
    id: 'owner-filter',
    what: 'owner filters removed (`owner = auth.uid()` is true for everyone)',
    apply: sub(/(?:\b\w+|"[^"]+")\."[^"]+" = auth\.uid\(\)/g, 'true'),
  },
  {
    id: 'tenant-check',
    what: 'shop membership checks removed (`is_member(shop)` is true)',
    // Calls only (their argument names a column), not the function's own definition.
    apply: sub(/public\.is_member\(([^()]*")\)/g, 'true'),
  },
  {
    id: 'role-widened',
    what: 'role checks widened to any signed-in user',
    apply: sub(/public\.has_role\('[^']+'\)/g, '(auth.uid() is not null)'),
  },
  {
    id: 'anonymous-allowed',
    what: 'signed-out visitors let in (policies, function grants, sign-in guards)',
    apply: all(
      sub(/ to authenticated (using|with check)/g, ' to anon, authenticated $1'),
      sub(
        /(grant execute on function public\."[^"]+"\(jsonb, text\)) to authenticated;/g,
        '$1 to anon, authenticated;',
      ),
      unreachable('Sign in first'),
    ),
  },
  {
    id: 'field-restriction',
    what: 'column-level grants widened to whole-table grants',
    apply: all(
      sub(/grant select \([^)]*\) on/g, 'grant select on'),
      sub(/grant insert \([^)]*\), update \([^)]*\) on/g, 'grant insert, update on'),
      sub(/grant (insert|update) \([^)]*\) on/g, 'grant $1 on'),
    ),
  },
  {
    id: 'rpc-guard',
    what: 'database-function refusals removed (every guard raise becomes a no-op)',
    apply: sub(/raise exception '[^']*' using errcode = '(42501|P0001)';/g, 'null;'),
  },
  {
    id: 'linked-row',
    what: 'linked-row checks removed (policy WITH CHECK and function "Not found" checks)',
    apply: all(
      sub(
        /\("[^"]+"\."[^"]+" is null or exists \(select 1 from public\."[^"]+" r where r\.id = "[^"]+"\."[^"]+"\)\)/g,
        'true',
      ),
      unreachable('Not found: a '),
    ),
  },
  {
    id: 'unpublished-product',
    what: 'place_order copies an unpublished perfume again (the C2-C leak restored)',
    apply: unreachable('Not found: a Perfume'),
  },
];

/** Restoring revoked access: the revoked read policy and the held function come back. */
export const restoreRevoked = (sql: string) =>
  `${sql}\ncreate policy "gs_restored_read" on public."barbers" for select to anon, authenticated using (true);\n` +
  `grant select on public."barbers" to anon, authenticated;\n` +
  `create or replace function public."create_appointment"(payload jsonb, idempotency_key text default null) returns jsonb language sql security definer set search_path = '' as $$ select payload $$;\n` +
  `grant execute on function public."create_appointment"(jsonb, text) to authenticated;\n`;
