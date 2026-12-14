import { describe, expect, it } from 'vitest';
import { nextIndex } from './roving-keys';

describe('tab keyboard navigation', () => {
  it('moves with the reading direction and wraps around', () => {
    expect(nextIndex('ArrowRight', 0, 3)).toBe(1);
    expect(nextIndex('ArrowRight', 2, 3)).toBe(0);
    expect(nextIndex('ArrowLeft', 0, 3)).toBe(2);
  });

  it('reverses Left/Right in right-to-left pages', () => {
    expect(nextIndex('ArrowLeft', 0, 3, { rtl: true })).toBe(1);
    expect(nextIndex('ArrowRight', 0, 3, { rtl: true })).toBe(2);
  });

  it('adds Up/Down only for vertical lists', () => {
    expect(nextIndex('ArrowDown', 1, 4, { vertical: true })).toBe(2);
    expect(nextIndex('ArrowUp', 0, 4, { vertical: true })).toBe(3);
    expect(nextIndex('ArrowDown', 1, 4)).toBeNull();
    expect(nextIndex('ArrowLeft', 1, 4, { vertical: true, rtl: true })).toBe(2);
  });

  it('jumps to the ends with Home and End and ignores other keys', () => {
    expect(nextIndex('End', 0, 4)).toBe(3);
    expect(nextIndex('Home', 3, 4)).toBe(0);
    expect(nextIndex('Enter', 1, 4)).toBeNull();
    expect(nextIndex('Tab', 1, 4)).toBeNull();
  });
});
