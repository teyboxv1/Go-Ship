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
import { emitterFor } from '../stacks';
import type { ProbeInput } from './probes';
import { unverifiedRuleItems, unverifiedRuleTitles } from './rules-item';
import { parseTestOutput } from './test-output';

const ORDER: BackendPhaseId[] = ['data', 'operations', 'flows', 'hardening', 'connect', 'deploy'];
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

/** What to run and what never to loosen, in the chosen stack's own words (S5 gap 32). */
function stackWords(target: BackendContractContent['target']) {
  return {
    command: emitterFor(target)?.testCommand ?? 'the backend tests',
    loosen:
      target === 'supabase'
        ? 'Turn off row-level security or grant a table to everyone'
        : 'Remove or loosen an access check (server/contract.json, app/GoShip/contract.json or the runtime)',
  };
}

/** The last phase is done: never "all pass" while critical rules are unverified (C0 task 10). */
function finalMessage(i: BackendCheckInput): string {
  const open = unverifiedRuleTitles(i.contract);
  if (!open.length)
    return `All ${i.phases.length} backend phases of ${i.projectName} pass Go Ship's checks. Try every journey with two different users and as a signed-out visitor.`;
  return [
    `The ${i.phases.length} backend phases of ${i.projectName} are built, but ${open.length} critical rule${open.length > 1 ? 's are' : ' is'} not verified:`,
    ...open.map((t) => `- ${t}`),
    '',
    "On Go Ship's evidence the app is not ready to go live: test each of these rules by hand (two users at once, and the wrong user), and try every journey with two different users and as a signed-out visitor.",
  ].join('\n');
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
      : finalMessage(i);
  }
  const fix = items.filter((x) => x.status === 'failed');
  const words = stackWords(i.contract.target);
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
    `- ${words.loosen}, or change a test so it passes.`,
    `- Say a test passed without running \`${words.command}\`.`,
    '',
    '## Done when',
    ...fix.map((x) => `- [ ] ${x.title}`),
    `- [ ] \`${words.command}\` passes every test (paste the full output into Go Ship)`,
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
    ...(emitterFor(i.contract.target)?.probes(probe) ?? []),
    ...unverifiedRuleItems(i.contract, [...included]),
  ].filter((x) => included.has(x.phase));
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
  // A phase with unverified critical rules may move on (else the loop dead-ends until C3),
  // but it never reads as "passes" (C0 task 10).
  const passed = counts.failed === 0 && testsOk;
  const rules = items.filter((x) => x.id === 'rule-unverified' && x.status === 'not_verified');
  const summary = !passed
    ? `Backend phase ${i.phase} is not done: ${counts.failed} failed, ${counts.not_verified} not verified${testsOk ? '' : ' (tests not passed or not run)'}.`
    : rules.length
      ? `Backend phase ${i.phase} can move on, but ${rules.length} critical rule${rules.length > 1 ? 's are' : ' is'} not verified: ${counts.passed} checks passed, ${tests.passed} tests ran and passed.`
      : `Backend phase ${i.phase} passes: ${counts.passed} checks passed, ${tests.passed} tests ran and passed${counts.not_verified ? `; ${counts.not_verified} to try by hand` : ''}.`;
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
