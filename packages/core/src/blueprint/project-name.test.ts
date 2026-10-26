import { describe, expect, it } from 'vitest';
import { cleanProjectName } from './project-name';

describe('cleanProjectName', () => {
  it('keeps good names', () => {
    expect(cleanProjectName('Bean There')).toBe('Bean There');
    expect(cleanProjectName('“Gym Class Booking”.')).toBe('Gym Class Booking');
    expect(cleanProjectName('حجز حصص النادي')).toBe('حجز حصص النادي');
  });

  it('removes dangling words from cut-off sentences', () => {
    expect(cleanProjectName('An app for my')).toBe('An app');
    expect(cleanProjectName('A bakery website where')).toBe('A bakery website');
    expect(cleanProjectName('Bean There: a coffee shop PWA where customers order')).toBe(
      'Bean There: a coffee shop PWA',
    );
  });

  it('returns empty when nothing usable is left', () => {
    expect(cleanProjectName('  the ')).toBe('');
  });
});
