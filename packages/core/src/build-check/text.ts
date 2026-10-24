import type { Evidence, ProjectSnapshot, SnapshotFile } from '@go-ship/schemas';

const STOP = new Set(
  'the a an and or of to for with in on by at as is are be will should must can it its this that from all each their your my our they them user users customer customers page pages screen screens view views show shows see list lists manage app web site add new get set use using into than then also only more most some any work works working able'.split(
    ' ',
  ),
);

/** Lower-case word stem, good enough to match "orders"/"ordering" with "order". */
export const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, '').replace(/(.)\1$/, '$1');

/** Meaningful words of a sentence or identifier (camelCase, kebab, snake and paths are split). */
export function words(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

export const isMostlyLatin = (text: string) => {
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const other = [...text].filter((c) => c.charCodeAt(0) > 127).length;
  return latin >= other;
};

/** All stems that appear anywhere in the code (identifiers, strings, paths). Built once per check. */
export function codeVocabulary(s: ProjectSnapshot): Set<string> {
  const vocab = new Set<string>();
  for (const f of s.files) {
    if (f.path === 'package.json' || f.path.endsWith('.md')) continue;
    for (const w of words(`${f.path} ${f.content}`)) vocab.add(stem(w));
  }
  return vocab;
}

/** Share of the requirement's words found in the code (0–1) and the words that were missing. */
export function coverageOf(text: string, vocab: Set<string>): { score: number; missing: string[] } {
  const ws = [...new Set(words(text).map(stem))];
  if (!ws.length) return { score: 1, missing: [] };
  const missing = ws.filter((w) => !vocab.has(w));
  return { score: (ws.length - missing.length) / ws.length, missing };
}

/** Every regex match with its file and 1-based line (for precise evidence). */
export function findAll(
  files: SnapshotFile[],
  re: RegExp,
  max = 50,
): (Evidence & { match: string })[] {
  const out: (Evidence & { match: string })[] = [];
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  for (const f of files) {
    for (const m of f.content.matchAll(g)) {
      const line = f.content.slice(0, m.index).split('\n').length;
      const excerpt = (f.content.split('\n')[line - 1] ?? '').trim().slice(0, 140);
      out.push({ path: f.path, line, excerpt, match: m[0] });
      if (out.length >= max) return out;
    }
  }
  return out;
}

export const codeFiles = (s: ProjectSnapshot) =>
  s.files.filter((f) => /\.(tsx?|jsx?|mjs|vue|svelte|astro|html?)$/.test(f.path));
export const styleFiles = (s: ProjectSnapshot) =>
  s.files.filter(
    (f) =>
      /\.(tsx?|jsx?|vue|svelte|astro|html?|css|scss|sass|less)$/.test(f.path) ||
      /tailwind\.config/.test(f.path),
  );
export const slug = (text: string) => words(text).map(stem).join('-');
