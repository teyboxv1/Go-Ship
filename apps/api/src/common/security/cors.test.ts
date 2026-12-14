import { describe, expect, it } from 'vitest';
import { isAllowedOrigin } from './cors';

describe('isAllowedOrigin', () => {
  const allowed = new Set(['https://go-ship.example']);

  it('allows only exact matches', () => {
    expect(isAllowedOrigin(allowed, 'https://go-ship.example')).toBe(true);
    for (const origin of ['https://go-ship.example.evil', 'http://go-ship.example', 'null', '']) {
      expect(isAllowedOrigin(allowed, origin)).toBe(false);
    }
  });

  it('refuses everything when the list is empty, and requests without Origin', () => {
    expect(isAllowedOrigin(new Set(), 'https://go-ship.example')).toBe(false);
    expect(isAllowedOrigin(allowed, undefined)).toBe(false);
  });
});
