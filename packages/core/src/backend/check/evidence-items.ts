import type { ApplicationEvidence, BackendCheckItem, BackendPhaseId } from '@go-ship/schemas';
import { item } from './item';

/*
 * C3-E: Build Check items from the application evidence. The binding item says whether the run
 * can count at all (unedited generated files, this revision, per-test output); one item per
 * critical rule says what the run shows for it. A rule is at most `passed` with `imported`
 * evidence, which means "reported by you", never verified by Go Ship.
 */

function bindingItem(e: ApplicationEvidence): BackendCheckItem {
  const base = {
    id: 'test-binding',
    title: 'The test run belongs to this contract revision',
    phase: 'data' as const,
    evidence: 'imported' as const,
  };
  const bad = e.binding.files.filter((f) => f.state === 'edited' || f.state === 'missing');
  if (bad.length)
    return item({
      ...base,
      status: 'failed',
      paths: bad.map((f) => f.path),
      detail: `Generated files differ from the pack: ${bad.map((f) => `${f.path} (${f.state})`).join(', ')}.`,
      fix: 'Restore these files from the backend pack exactly as Go Ship wrote them; put changes in new files.',
    });
  if (e.binding.revision === 'mismatch')
    return item({
      ...base,
      status: 'failed',
      detail: `The output is from contract revision ${e.binding.outputRevision}; this check is for revision ${e.revision}.`,
      fix: `Apply revision ${e.revision}'s files, run the tests again and paste the new output.`,
    });
  const unread = e.binding.files.filter((f) => f.state === 'unread');
  const why =
    e.output.level !== 'names'
      ? 'The output does not name each test, so Go Ship cannot match it to the manifest.'
      : e.binding.revision === 'missing'
        ? 'The output does not report its contract revision ([goship rN]).'
        : unread.length
          ? `Go Ship could not read ${unread.length} generated file(s) to compare them.`
          : '';
  return why
    ? item({
        ...base,
        status: 'not_verified',
        detail: why,
        fix: e.readiness.open.find((o) => o.startsWith('No output')) ?? '',
      })
    : item({
        ...base,
        status: 'passed',
        detail: `Revision ${e.revision}; ${e.binding.files.length} generated files match the manifest.`,
      });
}

function ruleItem(
  r: ApplicationEvidence['rules'][number],
  phase: BackendPhaseId,
): BackendCheckItem {
  const title = `Critical rule ${r.id}: ${r.statement}`;
  if (r.state === 'reported')
    return item({
      id: 'rule-reported',
      title,
      phase,
      status: 'passed',
      evidence: 'imported',
      detail: r.detail,
    });
  return item({
    id: 'rule-unverified',
    title: `Critical rule ${r.state.replace('_', ' ')}: ${r.id}: ${r.statement}`,
    phase,
    status: r.state === 'failed' ? 'failed' : 'not_verified',
    evidence: r.state === 'failed' ? 'imported' : 'manual',
    detail: r.detail,
    fix:
      r.state === 'failed'
        ? `Make the ${r.id} tests pass without changing them.`
        : `Test ${r.id} by hand: try to break the rule (as two users at once, and as the wrong user) and confirm it is refused.`,
  });
}

export function evidenceItems(
  e: ApplicationEvidence,
  phases: BackendPhaseId[],
): BackendCheckItem[] {
  const phase: BackendPhaseId = phases.includes('operations') ? 'operations' : phases[0]!;
  return [bindingItem(e), ...e.rules.map((r) => ruleItem(r, phase))];
}
