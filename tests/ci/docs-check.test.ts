import { describe, expect, it } from 'vitest';
import { checkDoc } from '../../scripts/ci/docs-check.mjs';

const enc = (s: string) => new TextEncoder().encode(s);
const exists = (p: string) => ['docs/PLAN.md', 'docs/adr/001.md', 'README.md'].includes(p);

describe('docs-only light validation', () => {
  it('accepts valid links, external links, anchors and fenced code', () => {
    const doc =
      '[a](adr/001.md) [b](../README.md#x) [c](https://x.y) [d](#top) [e](/docs/PLAN.md)\n```\n[f](missing.md)\n```\n';
    expect(checkDoc('docs/PLAN.md', enc(doc), exists)).toEqual([]);
  });

  it('reports broken relative links, conflict markers and invalid UTF-8', () => {
    expect(checkDoc('docs/PLAN.md', enc('[x](nope.md)'), exists)).toEqual([
      'docs/PLAN.md:1: broken relative link nope.md',
    ]);
    expect(checkDoc('docs/PLAN.md', enc('a\n<<<<<<< HEAD\nb\n>>>>>>> x\n'), exists)).toHaveLength(
      2,
    );
    expect(checkDoc('docs/PLAN.md', new Uint8Array([0xff, 0xfe, 0x41]), exists)).toEqual([
      'docs/PLAN.md: not valid UTF-8',
    ]);
  });
});
