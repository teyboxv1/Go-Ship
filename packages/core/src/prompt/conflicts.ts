import type { Blueprint, BuildSpecContent } from '@go-ship/schemas';
import { requirementText } from './clean-text';

/** A rule the user confirmed in the Blueprint that the generated spec contradicts. */
export interface SpecConflict {
  topic: string;
  /** The Blueprint wording the user confirmed. */
  blueprint: string;
  /** The line the build tool must follow; the Blueprint wins. */
  resolution: string;
}

// "guest checkout", "book without signing in", "no account needed".
const ALLOWS_GUEST =
  /\bguests?\s+(check\s?-?out|booking|bookings|orders?|purchases?)\b|without\s+(logging|signing|an?\s+account|registering|registration|sign[- ]?(in|up))|no\s+(account|sign[- ]?in|login|registration)\s+(is\s+)?(needed|required)/i;
// "checkout requires sign-in", "must sign in before booking", "Check out without signing in" (in a Cannot list).
const REQUIRES_SIGN_IN =
  /\b(check\s?-?out|booking|book|order(ing)?|purchas(e|ing))\b[^.;]{0,40}\b(requires?|needs?|must)\b[^.;]{0,15}\b(sign|log|an?\s+account|regist)|\bmust\s+(sign|log)\s+in\b|\b(sign|log)[- ]?in\s+(is\s+)?required\b/i;

const live = <T extends { status: string; text: string }>(xs: T[]) =>
  xs.filter((x) => x.status === 'confirmed' || x.status === 'unconfirmed').map((x) => x.text);

/** The user's own words on guest checkout vs sign-in (first matching line of each, if any). */
function checkoutStance(bp: Blueprint, decisions: { question: string; answer: string }[]) {
  const stated = [
    ...live(bp.userFlows),
    ...live(bp.coreFeatures),
    ...live(bp.constraints),
    ...decisions.map((d) => `${d.question} ${d.answer}`),
  ].map(requirementText);
  return {
    guestLine: stated.find((t) => ALLOWS_GUEST.test(t) && !REQUIRES_SIGN_IN.test(t)),
    signInLine: stated.find((t) => REQUIRES_SIGN_IN.test(t) && !ALLOWS_GUEST.test(t)),
  };
}

/** The user confirmed that guests can check out / book without an account. */
export function allowsGuestCheckout(
  bp: Blueprint,
  decisions: { question: string; answer: string }[] = [],
): boolean {
  const { guestLine, signInLine } = checkoutStance(bp, decisions);
  return !!guestLine && !signInLine;
}

/** Lines of the spec that say a role must sign in to check out / book. */
function specRequiresSignIn(spec: BuildSpecContent): boolean {
  return spec.roles.some(
    (r) =>
      REQUIRES_SIGN_IN.test(r.description) ||
      r.can.some((c) => REQUIRES_SIGN_IN.test(c)) ||
      // "Cannot: Check out without signing in" = sign-in required.
      r.cannot.some((c) => ALLOWS_GUEST.test(c) || /without\s+(sign|log)/i.test(c)),
  );
}

function specAllowsGuest(spec: BuildSpecContent): boolean {
  return spec.roles.some(
    (r) => ALLOWS_GUEST.test(r.description) || r.can.some((c) => ALLOWS_GUEST.test(c)),
  );
}

/**
 * Finds places where the spec (written by AI) contradicts what the user confirmed in the
 * Blueprint. The Blueprint always wins; each conflict becomes an explicit line in the prompt
 * and a warning for the user. Today it checks sign-in vs guest checkout, the clash that most
 * often breaks booking and shopping flows.
 */
export function findSpecConflicts(
  bp: Blueprint,
  spec: BuildSpecContent | null,
  decisions: { question: string; answer: string }[] = [],
): SpecConflict[] {
  if (!spec) return [];
  const { guestLine, signInLine } = checkoutStance(bp, decisions);
  const out: SpecConflict[] = [];
  if (guestLine && !signInLine && specRequiresSignIn(spec)) {
    out.push({
      topic: 'Guest checkout',
      blueprint: guestLine,
      resolution:
        'Guests can check out / book without signing in. Ignore any role or rule above that says checkout requires sign-in; offer account creation after the booking or order instead.',
    });
  }
  if (signInLine && !guestLine && specAllowsGuest(spec)) {
    out.push({
      topic: 'Sign-in before checkout',
      blueprint: signInLine,
      resolution:
        'Checkout / booking requires sign-in. Ignore any role or rule above that allows guest checkout; send signed-out users to sign in, then back to checkout.',
    });
  }
  return out;
}

/** "## Resolved conflicts" for the prompt (empty when there are none). */
export function conflictsText(cs: SpecConflict[]): string {
  if (!cs.length) return '';
  return [
    '## Resolved conflicts (these win over anything above)',
    ...cs.map((c) => `- **${c.topic}**: ${c.resolution} (The user confirmed: “${c.blueprint}”.)`),
    '',
  ].join('\n');
}
