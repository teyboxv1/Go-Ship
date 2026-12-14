import type { ApplicationEvidence } from '@go-ship/schemas';

/*
 * C3-E deployment readiness (fix plan §1.2). `checks_reported` only when every one of these holds;
 * otherwise `blocked`, with each open item. It describes the evidence the user supplied, never
 * the deployed app: Go Ship never says "verified", "secure" or "production-ready".
 *   - no operation is held and every critical rule is `reported`;
 *   - the run names each test, reports this revision, and the generated files are unedited;
 *   - no test failed, and at least as many passed as the pack has;
 *   - this revision's generated SQL was validated (`artifacts_validated`, the SQL gate).
 * A repository source is `not_assessed`: nothing reads repositories yet.
 */

export type Artifacts = 'validated' | 'failed' | 'not_validated';

export const CHECKS_REPORTED_LABEL =
  'Checks reported by you passed. Go Ship did not run them or inspect your deployed database.';

type Ev = Omit<ApplicationEvidence, 'readiness'>;

function openItems(e: Ev, artifacts: Artifacts, held: string[], cmd: string): string[] {
  const o = e.output;
  const files = e.binding.files.filter((f) => f.state !== 'match');
  return [
    ...held.map((op) => `${op} is held: it is not generated, so the app cannot run it.`),
    ...e.rules
      .filter((r) => r.state !== 'reported')
      .map((r) => `${r.id} (${r.statement}) is ${r.state.replace('_', ' ')}: ${r.detail}`),
    ...(o.level === 'names' ? [] : [`No output that names each test: run ${cmd}.`]),
    ...(e.binding.revision === 'match'
      ? []
      : e.binding.revision === 'mismatch'
        ? [`The output is from revision ${e.binding.outputRevision}, not revision ${e.revision}.`]
        : ['The output does not report its contract revision.']),
    ...files.map(
      (f) => `${f.path} is ${f.state} (the generated file must stay as Go Ship wrote it).`,
    ),
    ...(o.failed ? [`${o.failed} test(s) failed.`] : []),
    ...(o.level !== 'none' && o.passed < o.expected
      ? [`Only ${o.passed} test(s) passed; the pack has ${o.expected}.`]
      : []),
    ...(artifacts === 'validated'
      ? []
      : [
          artifacts === 'failed'
            ? "This revision's generated SQL failed Go Ship's SQL gate."
            : "This revision's generated files were not validated (the SQL gate runs only in the local Go Ship MCP server, for Supabase).",
        ]),
  ];
}

export function readiness(
  e: Ev,
  artifacts: Artifacts,
  held: string[],
  cmd: string,
): ApplicationEvidence['readiness'] {
  if (e.source.kind !== 'pasted')
    return {
      state: 'not_assessed',
      label: 'Go Ship cannot read repositories yet, so it has not assessed this project.',
      open: [],
    };
  const open = openItems(e, artifacts, held, cmd);
  return open.length
    ? {
        state: 'blocked',
        label: `Not ready to go live on Go Ship's evidence: ${open.length} open item${open.length > 1 ? 's' : ''}.`,
        open,
      }
    : { state: 'checks_reported', label: CHECKS_REPORTED_LABEL, open: [] };
}
