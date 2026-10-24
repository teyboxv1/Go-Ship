import type { TechCopyLang, TechDecision, ToolProfile } from '@go-ship/schemas';
import { fillCopy } from './questions';

const COMPLEX =
  /micro-?services?|kubernetes|\bk8s\b|kafka|service mesh|multi-?region|event sourcing/i;

/** Frameworks an app builder generates (from its preferred stack, e.g. "React + Vite"). */
export const builderStack = (tool: ToolProfile) =>
  tool.preferredStack
    .split('+')
    .map((p) => p.trim())
    .filter((p) => !/tailwind|shadcn|ui$/i.test(p))
    .join(' + ');

/**
 * Compatibility and complexity warnings for a decision (FR-09, BR-06/09).
 * The user's choice is kept; Go Ship only explains the risk.
 */
export function warningFor(
  d: Pick<TechDecision, 'area' | 'choice'>,
  tool: ToolProfile | null,
  maturity: string,
  copy: TechCopyLang,
): string | undefined {
  if (COMPLEX.test(d.choice) && maturity !== 'production')
    return fillCopy(copy.reasons['warn.complex']!, { x: d.choice });
  if (d.area === 'frontend' && tool?.kind === 'app-builder') {
    const stack = builderStack(tool);
    const main = stack.split('+')[0]!.trim().toLowerCase();
    if (main && !d.choice.toLowerCase().includes(main))
      return fillCopy(copy.reasons['warn.toolStack']!, { tool: tool.name, stack, x: d.choice });
  }
  return undefined;
}
