import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

/*
 * One SQL gate run in its own process (C0 task 7): a fresh in-memory Postgres (PGlite), the
 * Supabase shims sent by the service, the migration, then the pgTAP suite. The process exits after one run, so the
 * MCP server never holds PGlite's ~0.5 GB heap. No network, no files: only the SQL it is sent.
 */

interface Job {
  setup: string;
  migration: string;
  tests: string;
}

type Reply = { status: 'validated' | 'failed'; reason: string; failures: string[] };

async function run(job: Job): Promise<Reply> {
  const db = await PGlite.create({ extensions: { btree_gist } });
  try {
    await db.exec(job.setup);
    try {
      await db.exec(job.migration);
    } catch (e) {
      return {
        status: 'failed',
        reason: 'The migration does not apply.',
        failures: [(e as Error).message],
      };
    }
    const results = await db.exec(job.tests.replace('create extension if not exists pgtap;', ''));
    const lines = results
      .flatMap((r) => r.rows.flatMap((row) => Object.values(row)))
      .filter((v): v is string => typeof v === 'string' && /^(not )?ok\b/.test(v));
    const failed = lines.filter((l) => l.startsWith('not ok'));
    if (!lines.length)
      return { status: 'failed', reason: 'The pgTAP suite produced no results.', failures: [] };
    return failed.length
      ? {
          status: 'failed',
          reason: `${failed.length} of ${lines.length} pgTAP checks failed.`,
          failures: failed,
        }
      : {
          status: 'validated',
          reason: `Migration applied and ${lines.length} pgTAP checks passed on PGlite.`,
          failures: [],
        };
  } catch (e) {
    return {
      status: 'failed',
      reason: 'The pgTAP suite errored.',
      failures: [(e as Error).message],
    };
  } finally {
    await db.close().catch(() => undefined);
  }
}

process.once('message', (job: Job) => {
  void run(job).then((reply) => {
    process.send?.(reply, () => process.exit(0));
  });
});
