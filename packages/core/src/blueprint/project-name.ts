/** Words a real name never ends with — a name ending in one is a cut-off sentence. */
const DANGLING =
  /(?:^|\s+)(a|an|the|for|my|our|of|to|with|where|that|which|and|or|in|on|at|by|from|is|are|لـ|في|من|على|مع|و|التي|الذي)$/iu;

/**
 * Cleans an AI-suggested project name: no trailing punctuation or dangling words, at most 6 words
 * and 60 characters. Returns '' when nothing usable is left (the caller keeps the old name).
 */
export function cleanProjectName(raw: string): string {
  let name = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s.,:;!?،؛-]+$/u, '')
    .replace(/^["'“«]+|["'”»]+$/gu, '')
    .replace(/[\s.,:;!?،؛-]+$/u, '');
  const words = name.split(' ');
  if (words.length > 6) name = words.slice(0, 6).join(' ');
  while (DANGLING.test(name)) name = name.replace(DANGLING, '');
  name = name.replace(/[\s.,:;!?،؛-]+$/u, '');
  if (name.length > 60) name = name.slice(0, 60).replace(/\s+\S*$/, '');
  return name.length >= 2 ? name : '';
}
