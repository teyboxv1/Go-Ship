import type { BackendCheckItem } from '@go-ship/schemas';
import { files, item } from '../../check/item';
import type { ProbeInput } from '../../check/probes';
import { testsItem } from '../../check/tests-item';
import { hardeningProbes } from '../../check/probes-later';

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * Build Check for a TypeScript backend: generated migration, runtime and tests in place and
 * unedited, no secrets in frontend code, business rules finished, no string-built SQL, and the
 * imported Vitest results (never assumed).
 */
export function tsProbes(i: ProbeInput): BackendCheckItem[] {
  const out: BackendCheckItem[] = [];
  const shipped = (path: string) =>
    i.shipped.find((f) => f.path === path || f.path.startsWith(path));
  const has = (path: string) => i.snapshot.files.find((f) => f.path.endsWith(path));

  const mig = i.shipped.find((f) => f.path.startsWith('server/db/migrations/'));
  const inProject = mig && has(mig.path);
  out.push(
    item({
      id: 'migration-present',
      title: 'Generated migration is in server/db/migrations',
      phase: 'data',
      status: inProject
        ? squash(inProject.content) === squash(mig.content)
          ? 'passed'
          : 'warning'
        : 'failed',
      evidence: 'static',
      detail: inProject
        ? squash(inProject.content) === squash(mig.content)
          ? mig.path
          : 'Edited by hand or an older revision.'
        : `${mig?.path ?? 'The migration'} is missing.`,
      fix: inProject
        ? ''
        : `Copy \`${mig?.path}\` from the Go Ship backend pack and apply it to your database.`,
    }),
  );
  const runtime = ['server/runtime/engine.ts', 'server/app.ts', 'tests/backend.test.ts'].filter(
    (p) => !has(p),
  );
  out.push(
    item({
      id: 'runtime-present',
      title: 'Go Ship server runtime and tests are in place',
      phase: 'data',
      status: runtime.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: runtime.length
        ? `Missing: ${runtime.join(', ')}.`
        : 'server/ and tests/ are in place.',
      fix: runtime.length
        ? 'Copy the server/ and tests/ folders from the backend pack unchanged.'
        : '',
    }),
  );
  const client = i.snapshot.files.filter(
    (f) =>
      /\.(tsx?|jsx?)$/.test(f.path) &&
      !/(^|\/)(server|tests)\//.test(f.path) &&
      !/app\/api\//.test(f.path),
  );
  const secrets = client.filter((f) =>
    /BETTER_AUTH_SECRET|DATABASE_URL|INTERNAL_SECRET|PAYMENT_SECRET_KEY/.test(f.content),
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
        ? 'Read these values only in server/ code; the browser never needs them.'
        : '',
    }),
  );
  out.push(
    testsItem(i.tests, {
      command: 'npx vitest run tests',
      formats: 'the full output of `npx vitest run tests`, or a JUnit report (`--reporter=junit`)',
      tests: 'tests/ (backend.test.ts and its helpers)',
    }),
  );

  const ruleFiles = files(i.snapshot, /(^|\/)server\/rules\/[^/]+\.ts$/).filter(
    (f) => !/\/(index|types)\.ts$/.test(f.path),
  );
  const open = ruleFiles.filter(
    (f) => /done\s*=\s*false/.test(f.content) || /\/\/ TODO/.test(f.content),
  );
  out.push(
    item({
      id: 'rules-finished',
      title: 'Business rules finished in server/rules',
      phase: 'operations',
      status: !shipped('server/rules/') ? 'not_applicable' : open.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: open.length
        ? `Still TODO: ${open.map((f) => f.path).join(', ')}.`
        : 'Every rule file is done.',
      paths: open.map((f) => f.path),
      fix: open.length
        ? 'Build the TODO rules in these files, add a test for each, then set `done = true`.'
        : '',
    }),
  );
  const stringSql = files(i.snapshot, /\.(tsx?|jsx?)$/).filter(
    (f) =>
      /sql\.raw\(\s*[`'"][^`'"]*\$\{/.test(f.content) ||
      /\.(unsafe|query)\(\s*`[^`]*\$\{/.test(f.content),
  );
  out.push(
    item({
      id: 'no-string-sql',
      title: 'No SQL built from strings',
      phase: 'operations',
      status: stringSql.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: stringSql.length
        ? 'SQL is built by joining text with values.'
        : 'Queries use parameters.',
      paths: stringSql.map((f) => f.path),
      fix: stringSql.length
        ? 'Use the sql`` tag with ${value} parameters (never sql.raw with user input).'
        : '',
    }),
  );
  return [...out, ...hardeningProbes()];
}
