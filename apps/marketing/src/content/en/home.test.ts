import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { homeCopy } from './home';

/*
 * Copy checks. The tool list is compared with the product's own tool profiles by reading the
 * JSON file (the marketing app may not import @go-ship/content), so the site never lists a tool
 * Go Ship has no prompt profile for, or misses one it has.
 */
const profilesPath = fileURLToPath(
  new URL('../../../../../packages/content/src/tool-profiles.json', import.meta.url),
);

describe('home copy', () => {
  it('lists exactly the AI tools Go Ship has a prompt profile for', () => {
    const raw: unknown = JSON.parse(readFileSync(profilesPath, 'utf8'));
    const profiles = (Array.isArray(raw) ? raw : []) as { name?: unknown }[];
    const names = profiles.map((p) => p.name).filter((n): n is string => typeof n === 'string');
    expect(names.length).toBeGreaterThan(0);
    expect([...homeCopy('Go Ship').tools.names].sort()).toEqual([...names].sort());
  });

  it('takes the brand name from config, so a rename needs no copy change', () => {
    const copy = JSON.stringify(homeCopy('Brand X'));
    expect(copy).toContain('Brand X');
    expect(copy).not.toContain('Go Ship');
  });
});
