import type { BackendCheckItem } from '@go-ship/schemas';
import { files, item } from '../../check/item';
import type { ProbeInput } from '../../check/probes';
import { hardeningProbes } from '../../check/probes-later';
import { testsItem } from '../../check/tests-item';

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Build Check for a Laravel backend: generated migration, runtime and tests in place and unedited,
 * no secrets in frontend code, no mass assignment (`$guarded = []`), business rules finished, no
 * SQL built from strings, and the imported Pest results (never assumed).
 */
export function laravelProbes(i: ProbeInput): BackendCheckItem[] {
  const out: BackendCheckItem[] = [];
  const has = (path: string) => i.snapshot.files.find((f) => f.path.endsWith(path));
  const mig = i.shipped.find((f) => f.path.startsWith('database/migrations/sql/'));
  const inProject = mig && has(mig.path);
  const same = inProject && squash(inProject.content) === squash(mig.content);
  out.push(
    item({
      id: 'migration-present',
      title: 'Generated migration is in database/migrations',
      phase: 'data',
      status: inProject ? (same ? 'passed' : 'warning') : 'failed',
      evidence: 'static',
      detail: inProject
        ? same
          ? mig.path
          : 'Edited by hand or an older revision.'
        : `${mig?.path ?? 'The migration'} is missing.`,
      fix: inProject
        ? ''
        : `Copy \`${mig?.path}\` and its PHP migration from the backend pack, then run \`php artisan migrate\`.`,
    }),
  );
  const runtime = [
    'app/GoShip/Engine.php',
    'app/GoShip/contract.json',
    'routes/api.php',
    'tests/Feature/BackendContractTest.php',
  ].filter((p) => !has(p));
  out.push(
    item({
      id: 'runtime-present',
      title: 'Go Ship Laravel runtime and tests are in place',
      phase: 'data',
      status: runtime.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: runtime.length
        ? `Missing: ${runtime.join(', ')}.`
        : 'app/GoShip and tests/ are in place.',
      fix: runtime.length
        ? 'Copy the generated app/, routes/, database/ and tests/ files from the backend pack unchanged.'
        : '',
    }),
  );
  const client = i.snapshot.files.filter(
    (f) =>
      /\.(tsx?|jsx?|vue)$/.test(f.path) &&
      !/(^|\/)(vendor|app|tests|config|database)\//.test(f.path),
  );
  const secrets = client.filter((f) =>
    /APP_KEY|DB_PASSWORD|INTERNAL_SECRET|PAYMENT_SECRET_KEY/.test(f.content),
  );
  out.push(
    item({
      id: 'no-secrets-in-client',
      title: 'No secret keys in frontend code',
      phase: 'data',
      status: secrets.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: secrets.length
        ? 'Frontend files mention server secrets.'
        : 'Server secrets stay on the server.',
      paths: secrets.map((f) => f.path),
      fix: secrets.length
        ? 'Read these values only in Laravel config/ (env()); the browser never needs them.'
        : '',
    }),
  );
  const php = files(i.snapshot, /\.php$/).filter((f) => !/(^|\/)vendor\//.test(f.path));
  const guarded = php.filter((f) => /\$guarded\s*=\s*\[\s*\]/.test(f.content));
  out.push(
    item({
      id: 'no-mass-assignment',
      title: 'No mass assignment ($guarded = [])',
      phase: 'data',
      status: guarded.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: guarded.length
        ? 'Models accept every field from requests.'
        : 'Models list their writable fields in $fillable.',
      paths: guarded.map((f) => f.path),
      fix: guarded.length
        ? 'Remove `$guarded = []`; list only the operation inputs in `$fillable`.'
        : '',
    }),
  );
  out.push(
    testsItem(i.tests, {
      command: './vendor/bin/pest --log-junit pest-results.xml',
      formats: '`pest-results.xml`, or the full output of `./vendor/bin/pest` (or `php artisan test`)',
      tests: 'tests/Feature/ (the GoShip Pest tests)',
    }),
  );

  const rules = files(i.snapshot, /(^|\/)app\/GoShip\/Rules\/[^/]+Rule\.php$/);
  const open = rules.filter(
    (f) => /DONE\s*=\s*false/.test(f.content) || /\/\/ TODO/.test(f.content),
  );
  out.push(
    item({
      id: 'rules-finished',
      title: 'Business rules finished in app/GoShip/Rules',
      phase: 'operations',
      status: !i.shipped.some((f) => /Rules\/[^/]+Rule\.php$/.test(f.path))
        ? 'not_applicable'
        : open.length
          ? 'failed'
          : 'passed',
      evidence: 'static',
      detail: open.length
        ? `Still TODO: ${open.map((f) => f.path).join(', ')}.`
        : 'Every rule file is done.',
      paths: open.map((f) => f.path),
      fix: open.length
        ? 'Build the TODO rules in these files, add a Pest test for each, then set `DONE = true`.'
        : '',
    }),
  );
  const stringSql = php.filter(
    (f) =>
      /DB::(select|selectOne|statement|unprepared|insert|update|delete)\(\s*"[^"]*\$/.test(
        f.content,
      ) || /(whereRaw|selectRaw|orderByRaw|havingRaw|DB::raw)\(\s*"[^"]*\$/.test(f.content),
  );
  out.push(
    item({
      id: 'no-string-sql',
      title: 'No SQL built from strings',
      phase: 'operations',
      status: stringSql.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: stringSql.length
        ? 'SQL is built by putting variables inside the query text.'
        : 'Queries use bindings.',
      paths: stringSql.map((f) => f.path),
      fix: stringSql.length
        ? "Pass values as bindings (`whereRaw('x = ?', [$value])`), never inside the SQL text."
        : '',
    }),
  );
  return [...out, ...hardeningProbes()];
}
