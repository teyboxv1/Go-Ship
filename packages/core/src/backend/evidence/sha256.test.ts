import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { normalizedSha256, sha256 } from './sha256';

const node = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

describe('C3-E sha256 (pure, no crypto in core)', () => {
  it('matches node:crypto on empty, ASCII, UTF-8, block-boundary and long inputs', () => {
    const inputs = [
      '',
      'abc',
      'é ✓ 你好 🚀',
      'x'.repeat(55),
      'x'.repeat(56),
      'x'.repeat(64),
      'y'.repeat(119),
      'z'.repeat(100_003),
    ];
    for (const s of inputs) expect(sha256(s)).toBe(node(s));
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('a manifest hash ignores CRLF line endings, and nothing else', () => {
    expect(normalizedSha256('a\r\nb\r\n')).toBe(sha256('a\nb\n'));
    expect(normalizedSha256('a\nb\n ')).not.toBe(sha256('a\nb\n'));
  });
});
