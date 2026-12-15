import type {
  ApplicationEvidence,
  EvidenceSource,
  ManifestRule,
  ProjectSnapshot,
  TestManifest,
} from '@go-ship/schemas';
import type { TestResult } from '../security/evidence';
import { readiness, type Artifacts } from './readiness';
import { namedRunCommand, readRun, runRevision, type ReadRun } from './results';
import { matchRule } from './match';
import { normalizedSha256 } from './sha256';

/*
 * C3-E (plan §5, fix plan §1.2-1.3): application evidence from the user's project folder and the
 * output they supplied, matched against the manifest Go Ship computed for the stored revision.
 * A rule is `reported` only when its bound tests passed in a run that names each test, reports
 * this revision and was made with the generated files unedited. An edited test or migration, a
 * failing bound test or another revision's output is `failed`; anything Go Ship cannot match is
 * `not_verified`. `reported` is the most a user's app gets: never "verified".
 */

export interface EvidenceInput {
  manifest: TestManifest;
  snapshot: ProjectSnapshot | null;
  output?: string;
  source: EvidenceSource;
  artifacts: Artifacts;
  held: string[];
}

type Binding = ApplicationEvidence['binding'];
type RuleOut = ApplicationEvidence['rules'][number];

function fileBinding(m: TestManifest, s: ProjectSnapshot | null): Binding['files'] {
  return m.files.map((f) => {
    const got = s?.files.find((x) => x.path === f.path);
    if (!got) return { path: f.path, state: !s || s.skipped || s.truncated ? 'unread' : 'missing' };
    return { path: f.path, state: normalizedSha256(got.content) === f.sha256 ? 'match' : 'edited' };
  });
}

/** Why the run cannot count for any rule, if it cannot. */
function brokenBinding(b: Binding): string | null {
  if (b.revision === 'mismatch')
    return `the output reports revision ${b.outputRevision}, not this contract's revision`;
  const bad = b.files.filter((f) => f.state === 'edited' || f.state === 'missing');
  if (bad.length)
    return `generated files were ${bad.map((f) => `${f.state} (${f.path})`).join(', ')}`;
  return null;
}

function ruleState(
  r: ManifestRule,
  run: ReadRun,
  b: Binding,
  cmd: string,
): Pick<RuleOut, 'state' | 'detail'> {
  if (r.generation === 'held') return { state: 'held', detail: r.reason };
  if (r.generation === 'unsupported') return { state: 'unsupported', detail: r.reason };
  if (r.generation === 'unbound') return { state: 'not_verified', detail: r.reason };
  const broken = brokenBinding(b);
  if (broken) return { state: 'failed', detail: `Its tests cannot count: ${broken}.` };
  if (run.level !== 'names')
    return {
      state: 'not_verified',
      detail: `No output that names each test was supplied. Run ${cmd}.`,
    };
  const m = matchRule(r, run.results);
  if (m.failed.length)
    return {
      state: 'failed',
      detail: `${m.failed.length} ${r.tag} test(s) failed: ${m.failed[0]}`,
    };
  if (r.generation === 'agent' && !m.passed)
    return {
      state: 'not_verified',
      detail: `Requires implementation, or implemented but not verified: no ${r.tag} acceptance test ran and passed.`,
    };
  if (m.absent.length || m.skipped.length || m.extra < r.min)
    return {
      state: 'not_verified',
      detail: m.absent.length
        ? `${m.absent.length} ${r.tag} test(s) did not run: ${m.absent[0]}`
        : m.skipped.length
          ? `${m.skipped.length} ${r.tag} test(s) were skipped (a skipped or todo test never counts): ${m.skipped[0]}`
          : `${m.extra} of at least ${r.min} ${r.tag} API test(s) ran and passed.`,
    };
  if (b.revision !== 'match')
    return { state: 'not_verified', detail: 'The output does not report its contract revision.' };
  return {
    state: 'reported',
    detail:
      r.generation === 'agent'
        ? `${m.passed} ${r.tag} acceptance test(s) your coding agent wrote passed in the run you supplied (reported by you: Go Ship neither wrote nor ran them).`
        : `${m.passed} ${r.tag} test(s) passed in the run you supplied (reported, not run by Go Ship).`,
  };
}

export function applicationEvidence(i: EvidenceInput): ApplicationEvidence {
  const m = i.manifest;
  // A repository source is the interface for a later GitHub integration: nothing reads it yet.
  const run =
    i.source.kind === 'pasted'
      ? readRun(i.output)
      : { level: 'none' as const, results: [], summary: { passed: 0, failed: 0 } };
  const binding: Binding = {
    ...runRevision(run.results, m.revision),
    files: fileBinding(m, i.source.kind === 'pasted' ? i.snapshot : null),
  };
  const count = (o: TestResult['outcome']) => run.results.filter((x) => x.outcome === o).length;
  const output = {
    level: run.level,
    expected: m.tests,
    passed: run.level === 'names' ? count('passed') : run.summary.passed,
    failed: run.level === 'names' ? count('failed') : run.summary.failed,
    skipped: count('skipped'),
  };
  const cmd = namedRunCommand(m);
  const rules = m.rules.map((r) => ({
    id: r.id,
    statement: r.statement,
    ...ruleState(r, run, binding, cmd),
  }));
  const ev = { source: i.source, stack: m.stack, revision: m.revision, binding, output, rules };
  return { ...ev, readiness: readiness(ev, i.artifacts, i.held, cmd) };
}
