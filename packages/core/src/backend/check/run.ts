import type {
  BackendCheck,
  BackendCheckItem,
  BackendContractContent,
  BackendPhaseId,
  ProjectSnapshot,
  VerificationStatus,
} from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import type { BackendPhase } from '../pack/backend-phases';
import { connectProbes, flowProbes, hardeningProbes } from './probes-later';
import { dataProbes, type ProbeInput } from './probes';
import { operationProbes } from './probes-ops';
import { parseTestOutput } from './test-output';

const ORDER: BackendPhaseId[] = ['data', 'operations', 'flows', 'hardening', 'connect'];
const STATUSES: VerificationStatus[] = [
  'passed',
  'failed',
  'warning',
  'not_applicable',
  'not_verified',
];

export interface BackendCheckInput {
  id: string;
  projectId: string;
  projectName: string;
  toolName: string;
  contract: BackendContractContent;
  revision: number;
  phases: BackendPhase[];
  shipped: BackendFile[];
  testCount: number;
  snapshot: ProjectSnapshot;
  phase: number;
  testOutput?: string;
  now: string;
}

function fixPrompt(
  i: BackendCheckInput,
  phase: BackendPhase,
  items: BackendCheckItem[],
  passed: boolean,
) {
  if (passed) {
    const next = i.phases[i.phase];
    return next
      ? [
          `Backend phase ${i.phase} (${phase.title}) is done. Continue with the next phase.`,
          '',
          next.markdown,
        ].join('\n')
      : `All ${i.phases.length} backend phases of ${i.projectName} pass Go Ship's checks. Try every journey with two different users and as a signed-out visitor.`;
  }
  const fix = items.filter((x) => x.status === 'failed');
  const verify = items.filter((x) => x.status === 'not_verified' || x.status === 'warning');
  return [
    `# Backend fix pass — Phase ${i.phase} of ${i.phases.length}: ${phase.title}`,
    `Project: **${i.projectName}** · Tool: ${i.toolName} · The Backend Contract is \`docs/backend-contract.md\`.`,
    '',
    'Go Ship checked the project. Fix only these items, then stop.',
    '',
    '## Fix these',
    ...(fix.length
      ? fix.map(
          (x, n) =>
            `${n + 1}. **${x.title}**${
              x.paths.length
                ? ` (${x.paths
                    .slice(0, 3)
                    .map((p) => `\`${p}\``)
                    .join(', ')})`
                : ''
            } — ${x.fix}`,
        )
      : ['- Nothing failed.']),
    ...(verify.length
      ? ['', '## Then prove these', ...verify.map((x) => `- **${x.title}**: ${x.fix || x.detail}`)]
      : []),
    '',
    '## Do not',
    '- Edit the generated migration or tests; put changes in new migration files.',
    '- Turn off row-level security, or change a test so it passes.',
    '- Say a test passed without running `supabase test db`.',
    '',
    '## Done when',
    ...fix.map((x) => `- [ ] ${x.title}`),
    '- [ ] `supabase test db` passes every test (paste the output into Go Ship)',
    '',
  ].join('\n');
}

/**
 * Build Check for a backend phase (Phase 2, B5). Static probes read the project; the pgTAP result
 * comes only from output the user pasted. Checks of later phases are `not_applicable`. A phase
 * passes when nothing failed AND the tests ran and passed — an unverified test never passes.
 */
export function runBackendCheck(i: BackendCheckInput): BackendCheck {
  const phase = i.phases[i.phase - 1]!;
  const current = ORDER.indexOf(phase.id);
  const tests = parseTestOutput(i.testOutput, i.testCount);
  const probe: ProbeInput = {
    contract: i.contract,
    snapshot: i.snapshot,
    shipped: i.shipped,
    tests,
  };
  const included = new Set(i.phases.map((p) => p.id));
  const all = [
    ...dataProbes(probe),
    ...operationProbes(probe),
    ...(included.has('flows') ? flowProbes(probe) : []),
    ...hardeningProbes(),
    ...connectProbes(probe),
  ];
  const items = all.map((x) =>
    ORDER.indexOf(x.phase) > current
      ? {
          ...x,
          status: 'not_applicable' as const,
          detail: `Checked in the ${x.phase} phase.`,
          fix: '',
        }
      : x,
  );
  const counts = Object.fromEntries(
    STATUSES.map((s) => [s, items.filter((x) => x.status === s).length]),
  ) as BackendCheck['counts'];
  const testsOk = items.find((x) => x.id === 'pgtap-results')?.status === 'passed';
  const passed = counts.failed === 0 && testsOk;
  const summary = passed
    ? `Backend phase ${i.phase} passes: ${counts.passed} checks passed, ${tests.passed} tests ran and passed${counts.not_verified ? `; ${counts.not_verified} to try by hand` : ''}.`
    : `Backend phase ${i.phase} is not done: ${counts.failed} failed, ${counts.not_verified} not verified${testsOk ? '' : ' (tests not passed or not run)'}.`;
  return {
    id: i.id,
    projectId: i.projectId,
    phase: i.phase,
    phaseId: phase.id,
    phaseTitle: phase.title,
    totalPhases: i.phases.length,
    revision: i.revision,
    createdAt: i.now,
    items,
    tests,
    counts,
    passed,
    summary,
    fixPrompt: fixPrompt(i, phase, items, passed),
  };
}

export { parseTestOutput };
