import { describe, expect, it } from 'vitest';
import { fieldFromSpec } from './field-types';
import { fillHint } from './stacks/typescript/rule-templates';

const field = (name: string, type: string, notes: string) =>
  fieldFromSpec({ name, type, notes } as Parameters<typeof fieldFromSpec>[0], []);

describe('fieldFromSpec — times a later step records (V1 C5)', () => {
  it('is empty until the step that sets it', () => {
    expect(field('decidedAt', 'timestamptz', 'ISO datetime, set on approve/decline').nullable).toBe(
      true,
    );
    expect(field('pickedUpAt', 'datetime', 'set by borrower').nullable).toBe(true);
  });

  it('keeps a time the server sets on creation required', () => {
    expect(field('requestedAt', 'timestamptz', 'ISO datetime').nullable).toBe(false);
    expect(field('stampedAt', 'timestamptz', 'set by the server').nullable).toBe(false);
    expect(field('label', 'text', 'set by the owner').nullable).toBe(false);
  });
});

describe('fillHint — a rule-file TODO example fits the column', () => {
  it('names prices only for money', () => {
    expect(fillHint('money')).toContain('database prices');
    expect(fillHint('timestamptz')).toContain('current time');
    expect(fillHint('text')).toBe('');
  });
});
