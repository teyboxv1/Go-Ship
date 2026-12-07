import { lit } from './sql';

/*
 * C2-D: one probe of the generated security tests. `gs_test.probe` runs `prep` as the test
 * owner, then `action` as the caller (a real `anon` or `authenticated` Postgres role with that
 * user's id), reads `watch` before and after (as the owner), and always undoes everything, so
 * probes never depend on each other. The fixture rows it names must exist first (`needs`). It answers `rows:N[;same|;changed]`, `refused:<code>`
 * (42501 no privilege or a refusing guard, P0001 a refused state move) or `error:<code>:<msg>`.
 * The helper lives in a schema of the test transaction, which rolls back.
 */

export const PROBE_SQL = `create schema if not exists gs_test;
create or replace function gs_test.probe(who uuid, prep text, action text, watch text default null, needs text default null)
returns text language plpgsql as $gs$
declare n bigint := 0; w0 text; w1 text; code text; msg text; res text; present boolean;
begin
  -- The fixture rows a probe acts on must exist: a refusal on a missing row proves nothing.
  if needs is not null then
    execute 'select ' || needs into present;
    if not present then return 'error:GSFIX:a fixture row of this probe is missing'; end if;
  end if;
  begin
    if prep is not null then execute prep; end if;
    if watch is not null then execute 'select (' || watch || ')::text' into w0; end if;
    if who is null then
      execute 'set local role anon';
      perform set_config('request.jwt.claim.sub', '', true);
    else
      execute 'set local role authenticated';
      perform set_config('request.jwt.claim.sub', who::text, true);
    end if;
    execute action;
    get diagnostics n = row_count;
    execute 'reset role';
    if watch is not null then execute 'select (' || watch || ')::text' into w1; end if;
    res := 'rows:' || n || case when watch is null then '' when w0 is not distinct from w1 then ';same' else ';changed' end;
    raise exception 'gs-undo' using errcode = 'GSUND';
  exception
    when sqlstate 'GSUND' then return res;
    when others then
      get stacked diagnostics code = returned_sqlstate, msg = message_text;
      return case when code in ('42501', 'P0001') then 'refused:' || code else 'error:' || code || ':' || msg end;
  end;
end $gs$;`;

/** What a correct backend answers: the pattern of the probe's result. */
export const EXPECT = {
  /** Allowed: the statement ran and touched a row. */
  allow: '^rows:[1-9]',
  /** Refused by a table: no privilege, or no row the caller may touch. */
  denyTable: '^(rows:0|refused)',
  /** Refused by a database function: it raises. */
  denyFunction: '^refused',
  /** Refused, or ran without changing what is watched (an ignored field). */
  denyUnchanged: '^(refused|rows:[0-9]+;same)',
} as const;

export interface Probe {
  who: string | null;
  prep?: string;
  action: string;
  watch?: string;
  /** SQL that is true when every fixture row the probe names exists. */
  needs?: string;
  expect: string;
}

const sqlOrNull = (s: string | undefined) => (s === undefined ? 'null' : lit(s));

/** The probe call (shared with the local tests that read its raw result). */
export const probeCall = (p: Probe) =>
  `gs_test.probe(${p.who ? `${lit(p.who)}::uuid` : 'null'}, ${sqlOrNull(p.prep)}, ${lit(p.action)}, ${sqlOrNull(p.watch)}, ${sqlOrNull(p.needs)})`;

/** One tagged pgTAP assertion: `[case id] probe`. */
export const probeTest = (id: string, text: string, p: Probe) =>
  `select ok(${probeCall(p)} ~ ${lit(p.expect)}, ${lit(`[${id}] ${text}`)});`;
