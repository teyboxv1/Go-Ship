import { backendContent } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import { packOf } from '../evidence/test-evidence';
import { requirementHandoff } from '../pack/rule-handoff';
import { runtimeContract } from '../stacks/typescript/runtime-contract';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { toolLibrary } from '../test-fixtures-toollib';
import { requirementsOf, serverCheck, specRequirements } from './requirements';

/*
 * Output quality F-13: a confirmed requirement ("at most 14 days", "not your own tool") reaches the
 * operation, its rule file, the phase and the test list, and the operation answers 501 until done.
 */

const c = toolLibrary();
const requires = (id: string) =>
  runtimeContract(c).operations.find((o) => o.id === id) as { requires?: string[] };

describe('spec requirements', () => {
  it('reach the operations they are about, and keep them closed until built', () => {
    expect(requires('createBookingRequest').requires).toEqual(['R3', 'R4']);
    expect(requires('createTool').requires).toEqual(['R1', 'R2']);
    expect(requires('saveConditionNote').requires).toEqual(['R9']);
    const all = requirementsOf(c, { id: 'createBookingRequest' }).flatMap((r) => r.checks);
    expect(all.join('\n')).toMatch(/Range over 14 days/);
    expect(all.join('\n')).toMatch(/own tool/);
    expect(all.join('\n')).toMatch(/pending request for the same tool/);
  });

  it.each([
    ['typescript', 'server/rules/create-booking-request.ts'],
    ['laravel', 'app/GoShip/Rules/CreateBookingRequestRule.php'],
  ] as const)('are written in the %s rule file and the test manifest', (stack, path) => {
    const { files, manifest } = packOf(toolLibrary(stack), stack, backendContent.runtime);
    const rule = files.find((f) => f.path === path)!.content;
    expect(rule).toContain('R3 (spec)');
    expect(rule).toContain('Range over 14 days');
    expect(rule).toContain('REQUIRED before createBookingRequest runs');
    expect(manifest.rules.find((r) => r.id === 'R3')).toMatchObject({
      generation: 'agent',
      min: 1,
    });
  });

  it('stay on the phase list even when no action names them', () => {
    const loose = { ...c, requirements: c.requirements!.map((r) => ({ ...r, operations: [] })) };
    const lines = requirementHandoff(loose);
    expect(lines.join('\n')).toMatch(/R3 \(spec\).*could not tie it to an action/);
    expect(requirementHandoff(c).join('\n')).toMatch(
      /createBookingRequest.*501 needs_implementation/,
    );
  });

  it('do not block an action again for a sentence its typed rule already keeps', () => {
    for (const s of SAMPLES)
      for (const r of compileSample(s, 'typescript').requirements ?? [])
        expect(r.required, `${s.name} ${r.id}`).toEqual([]);
  });

  it('tell a refusal from a screen detail', () => {
    expect(serverCheck("End before start shows 'End date must be on or after start date'")).toBe(
      true,
    );
    expect(serverCheck('The list shows an empty-state picture')).toBe(false);
  });

  it('keep a rule with something to refuse when no operation claims it', () => {
    const rule = { id: 'R99', given: 'x', when: 'y', then: 'z', edgeCases: ['Over 3 is refused'] };
    const [r] = specRequirements(c, [rule as Parameters<typeof specRequirements>[1][number]]);
    expect(r).toMatchObject({ id: 'R99', operations: [], required: [] });
  });
});
