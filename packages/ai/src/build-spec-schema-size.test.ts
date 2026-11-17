import { BuildSpecAiOutputSchema } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

/**
 * Claude's structured outputs reject a schema whose compiled grammar is too large (400 "The
 * compiled grammar is too large"). The offline tests use the fake AI and cannot see that, so
 * this guards the size. 59 typed values was accepted by the real API on 2026-11-11; a nested
 * `structure` object on top of the rest was rejected.
 */
describe('build-spec AI schema', () => {
  it('stays within the size the Claude API accepted', () => {
    const json = JSON.stringify(z.toJSONSchema(BuildSpecAiOutputSchema));
    const typed = json.match(/"type":"(string|number|array|object)"/g) ?? [];
    // Growing past this? Check the real API first, or move the new part to its own AI call.
    expect(typed.length).toBeLessThanOrEqual(59);
  });
});
