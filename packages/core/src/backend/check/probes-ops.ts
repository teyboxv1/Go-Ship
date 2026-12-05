import type { BackendCheckItem } from '@go-ship/schemas';
import { compileRpcs } from '../compile/rpc';
import { files, GENERATED_SQL, item } from './item';
import type { ProbeInput } from './probes';

/** Operations phase: every TODO function was finished in a new migration; no SQL built from strings. */
export function operationProbes(i: ProbeInput): BackendCheckItem[] {
  const generated = i.shipped
    .find((f) => f.path.includes('/migrations/'))!
    .path.split('/')
    .pop()!;
  const own = files(i.snapshot, /(^|\/)supabase\/migrations\/[^/]+\.sql$/).filter(
    (f) => !f.path.endsWith(generated) && !GENERATED_SQL.test(f.content),
  );
  const todo = compileRpcs(i.contract).filter((r) => !r.complete || /TODO/.test(r.sql));
  const missing = todo.filter(
    (r) =>
      !own.some((f) =>
        new RegExp(
          `create\\s+or\\s+replace\\s+function\\s+public\\."?${r.name}"?\\s*\\(`,
          'i',
        ).test(f.content),
      ),
  );
  const stringSql = [
    ...files(i.snapshot, /\.sql$/).filter(
      (f) => !GENERATED_SQL.test(f.content) && /execute\s+[^;]*\|\|/i.test(f.content),
    ),
    ...files(i.snapshot, /\.(tsx?|jsx?)$/).filter((f) =>
      /\.(query|raw|execute|unsafe)\(\s*`[^`]*\b(select|insert|update|delete)\b[^`]*\$\{/i.test(
        f.content,
      ),
    ),
  ];
  return [
    item({
      id: 'todos-finished',
      title: 'Business rules finished in the database functions',
      phase: 'operations',
      status: !todo.length ? 'not_applicable' : missing.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: !todo.length
        ? 'No function had TODOs.'
        : missing.length
          ? `Not redefined in a new migration yet: ${missing.map((r) => r.name).join(', ')}.`
          : 'Every function with TODOs was redefined in a new migration.',
      paths: own.map((f) => f.path),
      fix: missing.length
        ? `In a new migration, \`create or replace\` these functions and finish their TODO rules: ${missing.map((r) => r.name).join(', ')}.`
        : '',
    }),
    item({
      id: 'no-string-sql',
      title: 'No SQL built from strings',
      phase: 'operations',
      status: stringSql.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: stringSql.length
        ? 'SQL is built by joining text with user input.'
        : 'Queries use parameters or the Supabase client.',
      paths: stringSql.map((f) => f.path),
      fix: stringSql.length
        ? 'Replace string-built SQL with parameters (format with %L / USING in functions, the Supabase client or query parameters in code).'
        : '',
    }),
  ];
}
