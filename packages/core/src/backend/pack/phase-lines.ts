import type { BackendContractContent, BackendPhaseId } from '@go-ship/schemas';
import { adapterMap } from '../api/adapter-map';
import { compileRpcs } from '../compile/rpc';
import { handoff, requirementHandoff } from './rule-handoff';

type C = BackendContractContent;

/** The generated test suite of each stack, in its own words (S5 gap 32). */
const TESTS: Partial<Record<C['target'], string>> = {
  supabase: 'pgTAP tests (`supabase/tests`)',
  typescript: 'Vitest tests (`tests/backend.test.ts`, database rules in `tests/db-rules.test.ts`)',
  laravel:
    'Pest tests (`tests/Feature/BackendContractTest.php`, database rules in `tests/Feature/DbRulesTest.php`)',
};

/** Project-specific facts each backend phase needs, as Markdown list lines. */
export function phaseLines(c: C, id: BackendPhaseId, testCount: number): string[] {
  switch (id) {
    case 'data':
      return [
        `${c.entities.length} tables: ${c.entities.map((e) => e.table).join(', ')}.`,
        // pgTAP plans are counted; the server suites build their cases from the contract at run time.
        c.target === 'supabase'
          ? `${testCount} ${TESTS.supabase} come with the backend.`
          : `${TESTS[c.target] ?? 'Tests'} come with the backend and cover all ${testCount} actions; the run prints how many cases that makes.`,
        // C3-F: computed from the generated files, so the prompt never claims more than they do.
        '`goship/ASSURANCE.md` lists each critical rule as enforced, held or manual, with its generated tests; every rule is unverified until a run you report matches the manifest.',
      ];
    case 'operations': {
      const unfinished = compileRpcs(c)
        .filter((r) => !r.complete || /TODO/.test(r.sql))
        .map((r) => `\`${r.name}\`: finish the TODO lines (${r.operation}).`);
      // V1: who does what, per rule (pack/rule-handoff.ts); ASSURANCE.md keeps the evidence.
      const rules = c.invariants
        .filter((v) => v.enforcement !== 'constraint' && v.enforcement !== 'rls')
        .map((v) => handoff(c, v));
      return [...unfinished, ...rules, ...requirementHandoff(c)];
    }
    case 'flows':
      return [
        ...c.integrations.map(
          (i) =>
            `${i.name}: ${i.purpose}; on failure: ${i.failure}${i.webhook ? `; webhook signed, replay window ${i.webhook.replayWindowSeconds}s` : ''}.`,
        ),
        ...c.jobs.map(
          (j) =>
            `Job ${j.name}: ${j.trigger}; key ${j.idempotencyKey}; ${j.retries} retries${j.deadLetter ? ', then dead letter' : ''}.`,
        ),
        ...c.storage.map(
          (s) =>
            `Bucket ${s.bucket} (${s.visibility}): max ${Math.round(s.maxBytes / 1048576)} MB, ${s.mime.join(', ')}; owner-only access.`,
        ),
        ...c.operations
          .filter((o) => o.exposure === 'internal')
          .map(
            (o) => `Internal operation ${o.id} (server only, never from the browser): ${o.source}.`,
          ),
      ];
    case 'hardening':
      return [
        ...c.environment.vars.map(
          (v) =>
            `\`${v.name}\` — ${v.scope === 'client' ? 'client (safe in the browser)' : 'server only'}.`,
        ),
        `Rate classes: ${[...new Set(c.operations.map((o) => o.rateClass))].join(', ')} (auth strictest).`,
        `Backups: recovery point ${c.environment.backups.rpo}, recovery time ${c.environment.backups.rto}.`,
        ...c.retention.map(
          (r) => `Retention ${r.entity}: keep ${r.keep}; on account deletion: ${r.deletion}.`,
        ),
      ];
    case 'connect':
      return adapterMap(c).map(
        (a) => `\`${a.file}\` → \`${a.fn}\`: \`${a.call}\`${a.note ? ` — ${a.note}` : ''}`,
      );
    case 'deploy':
      return [
        `Environment variables to set on the host: ${c.environment.vars.map((v) => `\`${v.name}\`${v.scope === 'client' ? ' (client)' : ' (server only)'}`).join(', ')}.`,
        `Backups: recovery point ${c.environment.backups.rpo}, recovery time ${c.environment.backups.rto}.`,
      ];
  }
}
