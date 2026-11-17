import type {
  BackendContractContent,
  BackendCheckItem,
  ProjectSnapshot,
  TestRun,
} from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import { files, item } from './item';
import { testsItem } from './tests-item';

export interface ProbeInput {
  contract: BackendContractContent;
  snapshot: ProjectSnapshot;
  /** What Go Ship shipped (migration + tests), to compare with what is in the project. */
  shipped: BackendFile[];
  tests: TestRun;
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Data phase: the generated migration and tests are in place, unchanged, and RLS stays on. */
export function dataProbes(i: ProbeInput): BackendCheckItem[] {
  const out: BackendCheckItem[] = [];
  const shippedMigration = i.shipped.find((f) => f.path.includes('/migrations/'))!;
  const name = shippedMigration.path.split('/').pop()!;
  const inProject = files(i.snapshot, /(^|\/)supabase\/migrations\/[^/]+\.sql$/);
  const migration =
    inProject.find(
      (f) => f.path.endsWith(`/${name}`) || f.path === `supabase/migrations/${name}`,
    ) ?? inProject.find((f) => /Backend Contract revision \d+/.test(f.content));
  out.push(
    migration
      ? item({
          id: 'migration-present',
          title: 'Generated migration is in supabase/migrations',
          phase: 'data',
          status: 'passed',
          evidence: 'static',
          detail: migration.path,
          paths: [migration.path],
        })
      : item({
          id: 'migration-present',
          title: 'Generated migration is in supabase/migrations',
          phase: 'data',
          status: 'failed',
          evidence: 'static',
          detail: `No ${name} in supabase/migrations.`,
          fix: `Copy \`${shippedMigration.path}\` from the Go Ship backend pack into \`supabase/migrations/\` unchanged and apply it.`,
        }),
  );
  if (migration) {
    const same = squash(migration.content) === squash(shippedMigration.content);
    out.push(
      item({
        id: 'migration-unedited',
        title: 'Generated migration was not edited by hand',
        phase: 'data',
        status: same ? 'passed' : 'warning',
        evidence: 'static',
        detail: same
          ? 'Matches the Backend Contract.'
          : 'Differs from what Go Ship compiled (edited by hand, or an older revision).',
        paths: [migration.path],
        fix: same
          ? ''
          : `Restore \`${migration.path}\` from the latest Go Ship backend pack; put your own changes in a new migration file.`,
      }),
    );
  }
  const testsFile = i.shipped.find((f) => f.path.includes('/tests/'))!;
  const hasTests = i.snapshot.files.some((f) => f.path.endsWith(testsFile.path));
  out.push(
    item({
      id: 'tests-present',
      title: 'Generated pgTAP tests are in supabase/tests',
      phase: 'data',
      status: hasTests ? 'passed' : 'failed',
      evidence: 'static',
      detail: hasTests ? testsFile.path : `${testsFile.path} is missing.`,
      fix: hasTests ? '' : `Copy \`${testsFile.path}\` from the backend pack into the project.`,
    }),
  );
  const leaks = files(i.snapshot, /\.sql$/).filter((f) =>
    /disable\s+row\s+level\s+security|grant\s+all\s+on\s+[^;]*\s+to\s+(anon|public)\b/i.test(
      f.content,
    ),
  );
  out.push(
    item({
      id: 'rls-kept',
      title: 'Row-level security is never turned off',
      phase: 'data',
      status: leaks.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: leaks.length
        ? 'A migration disables row-level security or grants a table to everyone.'
        : 'No migration disables it.',
      paths: leaks.map((f) => f.path),
      fix: leaks.length
        ? 'Remove the statement that disables row-level security or grants everything to anon; add a policy for the access you need instead.'
        : '',
    }),
  );
  const client = i.snapshot.files.filter(
    (f) =>
      /\.(tsx?|jsx?|vue|svelte|astro)$/.test(f.path) &&
      !/(^|\/)(supabase|server|api)\//.test(f.path),
  );
  const secrets = client.filter((f) =>
    /service_role|SUPABASE_SERVICE_ROLE_KEY|PAYMENT_SECRET_KEY|PAYMENT_WEBHOOK_SECRET/.test(
      f.content,
    ),
  );
  out.push(
    item({
      id: 'no-secrets-in-client',
      title: 'No secret keys in frontend code',
      phase: 'data',
      status: secrets.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: secrets.length
        ? 'Frontend files mention the service role key or a payment secret.'
        : 'Only public keys in frontend files.',
      paths: secrets.map((f) => f.path),
      fix: secrets.length
        ? 'Move every use of the service role key or payment secrets into Supabase Edge Functions; the browser uses only the anon key.'
        : '',
    }),
  );
  out.push(testsItem(i.tests));
  return out;
}
