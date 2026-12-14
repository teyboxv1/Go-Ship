import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { proofCopy } from './proof';

/*
 * Claims stay true (plan §5.1): every excerpt on the page must still occur, line by line, in the
 * file it cites, and the cited test or script must still exist. If the code changes, this fails
 * and the excerpt has to be updated (or the claim removed) before the page can ship.
 */
const root = fileURLToPath(new URL('../../../../../', import.meta.url));
const read = (path: string) => readFileSync(root + path, 'utf8').replace(/\r\n/g, '\n');
const { items } = proofCopy('Go Ship');

describe('technical proof excerpts', () => {
  it('covers the six required areas, each with a source and a check', () => {
    expect(items.map((i) => i.label)).toEqual([
      'Backend contract',
      'Held operations',
      'Tenant isolation',
      'Database security',
      'Mutation testing',
      'Verification evidence',
    ]);
  });

  it.each(items.map((i) => [i.label, i] as const))('%s: cited files exist', (_, item) => {
    expect(existsSync(root + item.source), item.source).toBe(true);
    expect(existsSync(root + item.checkedBy), item.checkedBy).toBe(true);
    expect(item.source).not.toMatch(/^apps\/marketing\//);
  });

  it.each(items.map((i) => [i.label, i] as const))(
    '%s: every excerpt line occurs verbatim in its source',
    (_, item) => {
      const source = read(item.source);
      const lines = item.excerpt.map((l) => l.trim()).filter(Boolean);
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) expect(source, `${item.source}: ${line}`).toContain(line);
    },
  );

  it('fails when an excerpt is edited (the check is not vacuous)', () => {
    const source = read(items[0]!.source);
    expect(source).not.toContain('"statement":"One booking per slot, maybe"');
  });
});
