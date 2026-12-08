import type { BackendContractContent } from '@go-ship/schemas';
import { operationBlocks } from '../validate/holds';

/*
 * The "Held actions" section (C0 task 5b): operations Go Ship did not generate because their
 * access could not be scoped safely, each with its plain explanation, so the user knows what is
 * missing and why. Each comes back as a permission question in the review.
 */

export function heldLines(c: BackendContractContent): string[] {
  return operationBlocks(c).map((f) => `- **${f.subject}** — ${f.message}`);
}

export function heldSection(c: BackendContractContent): string[] {
  const lines = heldLines(c);
  if (!lines.length) return [];
  return [
    '',
    '## Held actions (not built yet)',
    'Go Ship left these actions out: no table policy, function, route or step is generated for them. Do not build them by hand.',
    ...lines,
  ];
}
