import type { ApplicationEvidence, TestManifest } from '@go-ship/schemas';
import { TestManifestSchema } from '@go-ship/schemas';
import { TEST_MANIFEST_PATH } from './manifest';

/*
 * V1 (owner decision, option B): one plain status per critical rule, for the Backend screen.
 *   - enforced: a file Go Ship generated enforces it (with or without a generated test);
 *   - requires_implementation: the coding agent must build it (its operation is refused, or for a
 *     side effect runs without it, until then);
 *   - implemented_not_verified: a Build Check ran, but no acceptance test of it passed yet;
 *   - reported / failed: the user's own run named its tests (never "verified");
 *   - blocked: held for safety, or nothing Go Ship generates covers it.
 * Computed from the generated test manifest and the latest Build Check only: never assigned.
 */

export type RuleStatusState =
  | 'enforced'
  | 'enforced_untested'
  | 'requires_implementation'
  | 'implemented_not_verified'
  | 'reported'
  | 'failed'
  | 'blocked';

export interface RuleStatus {
  id: string;
  statement: string;
  state: RuleStatusState;
  detail: string;
}

/** The pack's test manifest, if it ships one. */
export function packManifest(files: { path: string; content: string }[]): TestManifest | null {
  const f = files.find((x) => x.path === TEST_MANIFEST_PATH);
  if (!f) return null;
  const parsed = TestManifestSchema.safeParse(JSON.parse(f.content));
  return parsed.success ? parsed.data : null;
}

export function ruleStatuses(
  m: TestManifest,
  evidence?: Pick<ApplicationEvidence, 'revision' | 'rules'> | null,
): RuleStatus[] {
  const run = evidence && evidence.revision === m.revision ? evidence : null;
  return m.rules.map((r) => {
    const base = { id: r.id, statement: r.statement };
    if (r.generation === 'held' || r.generation === 'unsupported')
      return { ...base, state: 'blocked', detail: r.reason };
    const got = run?.rules.find((x) => x.id === r.id);
    if (got?.state === 'reported' || got?.state === 'failed')
      return { ...base, state: got.state, detail: got.detail };
    if (r.generation === 'agent')
      return got
        ? { ...base, state: 'implemented_not_verified', detail: got.detail }
        : { ...base, state: 'requires_implementation', detail: r.reason };
    return {
      ...base,
      state: r.generation === 'bound' ? 'enforced' : 'enforced_untested',
      detail: got?.detail ?? r.reason,
    };
  });
}
