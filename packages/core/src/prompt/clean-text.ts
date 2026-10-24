import type { BlueprintItem } from '@go-ship/schemas';

// Reply words a user types before the actual requirement ("Yes — guests can order…").
// "No" is deliberately kept: it carries meaning ("No — admin is menu only").
const REPLY_PREFIX =
  /^(yes|yeah|yep|sure|ok(ay)?|correct|right|exactly|نعم|أجل|تمام)\s*[—–\-,:.!،]+\s*/i;

const capitalize = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Display text for a requirement: drops a leading "Yes —" style reply. Stored text is never changed. */
export function requirementText(text: string): string {
  const stripped = text.trim().replace(REPLY_PREFIX, '');
  return stripped === text.trim() ? stripped : capitalize(stripped);
}

/** Page entries render as a short bold name; any description after ":" or "—" follows it. */
export function pageText(text: string): string {
  const clean = requirementText(text);
  const m = /^(.+?)\s*(?::|—|–)\s+(.+)$/.exec(clean);
  if (!m || m[1]!.split(/\s+/).length > 6) return clean;
  return `**${capitalize(m[1]!)}** — ${m[2]}`;
}

/** Comparison key: ignores reply words, case and punctuation. */
export const itemKey = (text: string) =>
  requirementText(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Drops items whose text repeats an earlier item once reply words, case and punctuation are ignored. */
export function dedupeItems(items: BlueprintItem[]): BlueprintItem[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = itemKey(i.text);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
