import type { ApplicationEvidence, BackendContractContent } from '@go-ship/schemas';
import type { BackendPhase } from '../pack/backend-phases';
import { unverifiedRuleTitles } from './rules-item';

interface Done {
  projectName: string;
  contract: BackendContractContent;
  phases: BackendPhase[];
}

const TRY = 'try every journey with two different users and as a signed-out visitor.';

/**
 * The last phase is done: never "all pass" while critical rules are unverified (C0 task 10). With
 * C3-E evidence, the message is the deployment readiness: `checks_reported` (its fixed label),
 * or `blocked` with every open item. Go Ship never calls a user's app verified or ready.
 */
export function finalMessage(i: Done, evidence?: ApplicationEvidence): string {
  if (evidence) {
    const r = evidence.readiness;
    if (r.state === 'checks_reported')
      return `The ${i.phases.length} backend phases of ${i.projectName} are built. ${r.label} Before going live, ${TRY}`;
    return [
      `The ${i.phases.length} backend phases of ${i.projectName} are built. ${r.label}`,
      ...r.open.map((o) => `- ${o}`),
      '',
      `Resolve these, then run the tests again and paste the output. Also ${TRY}`,
    ].join('\n');
  }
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
