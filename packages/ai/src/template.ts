import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Literal URLs (not a template string) so bundlers like Turbopack map each name to its own file.
const PROMPT_URLS = {
  'extract-blueprint': new URL('./prompts/extract-blueprint.md', import.meta.url),
  'interpret-answer': new URL('./prompts/interpret-answer.md', import.meta.url),
  'tailor-question': new URL('./prompts/tailor-question.md', import.meta.url),
  'analyze-input': new URL('./prompts/analyze-input.md', import.meta.url),
  'grill-round': new URL('./prompts/grill-round.md', import.meta.url),
  'propose-structure': new URL('./prompts/propose-structure.md', import.meta.url),
  'tech-question': new URL('./prompts/tech-question.md', import.meta.url),
  'follow-up': new URL('./prompts/follow-up.md', import.meta.url),
  'review-build': new URL('./prompts/review-build.md', import.meta.url),
  'build-spec': new URL('./prompts/build-spec.md', import.meta.url),
  'backend-contract': new URL('./prompts/backend-contract.md', import.meta.url),
} as const;

export type PromptName = keyof typeof PROMPT_URLS;

const cache = new Map<PromptName, string>();

export function loadPrompt(name: PromptName): string {
  const hit = cache.get(name);
  if (hit) return hit;
  const text = readFileSync(PROMPT_URLS[name], 'utf8');
  cache.set(name, text);
  return text;
}

/** Short hash of a prompt template: part of cache keys, so editing a prompt invalidates its outputs. */
export function promptHash(name: PromptName): string {
  return createHash('sha256').update(loadPrompt(name)).digest('hex').slice(0, 12);
}

/** Fills {{vars}}. Unknown placeholders throw so templates and code never drift silently. */
export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in vars)) throw new Error(`Missing template variable: ${key}`);
    return vars[key]!;
  });
}
