import { readFileSync } from 'node:fs';

const cache = new Map<string, string>();

export function loadPrompt(
  name:
    'extract-blueprint' | 'interpret-answer' | 'tailor-question' | 'analyze-input' | 'grill-round',
): string {
  const hit = cache.get(name);
  if (hit) return hit;
  const text = readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), 'utf8');
  cache.set(name, text);
  return text;
}

/** Fills {{vars}}. Unknown placeholders throw so templates and code never drift silently. */
export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in vars)) throw new Error(`Missing template variable: ${key}`);
    return vars[key]!;
  });
}
