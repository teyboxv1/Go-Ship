import { backendContent } from '@go-ship/content';
import type { BackendContractContent, Invariant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { assuranceMarkdown } from '../evidence/assurance';
import { packOf } from '../evidence/test-evidence';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { unenforcedFor } from './unenforced';
import { agentRules, requiredRules } from './agent';

/*
 * V1 (owner decision, option B): a code-only business rule no longer keeps its operation out of
 * an own-server pack. The operation ships with a fail-closed stub (refused, 501, until the coding
 * agent marks its rule file done), its rule file says what to build and test, and the evidence
 * says "requires implementation". Supabase has no stub, so a required rule still holds there.
 */

const travel = SAMPLES.find((s) => s.name === 'travel')!;
const op = (c: BackendContractContent, id: string) => c.operations.find((o) => o.id === id)!;
const contractJson = (files: { path: string; content: string }[], path: string) =>
  JSON.parse(files.find((f) => f.path === path)!.content) as {
    operations: { id: string; requires?: string[] }[];
  };

describe('V1: rules the coding agent implements (option B)', () => {
  it('a required code-only rule holds on Supabase, and ships as a stub on the own-server stacks', () => {
    const sb = compileSample(travel);
    expect(unenforcedFor(sb, op(sb, 'createBooking')).map((v) => v.id)).toEqual(['INV-2']);
    for (const stack of ['typescript', 'laravel'] as const) {
      const c = compileSample(travel, stack);
      expect(unenforcedFor(c, op(c, 'createBooking')), stack).toEqual([]);
      expect(requiredRules(c, op(c, 'createBooking')).map((v) => v.id)).toEqual(['INV-2']);
    }
  });

  it('the TypeScript pack refuses the operation until its rule file is done, and says what to build', () => {
    const c = compileSample(travel, 'typescript');
    const { files, manifest } = packOf(c, 'typescript', backendContent.runtime);
    const rc = contractJson(files, 'server/contract.json');
    expect(rc.operations.find((o) => o.id === 'createBooking')?.requires).toEqual(['INV-2']);
    // Operations without required rules carry no `requires` (earlier packs are unchanged).
    expect(rc.operations.filter((o) => o.requires).map((o) => o.id)).toEqual(['createBooking']);
    const rule = files.find((f) => f.path === 'server/rules/create-booking.ts')!.content;
    expect(rule).toContain('REQUIRED before createBooking runs: INV-2');
    expect(rule).toContain('501 needs_implementation');
    expect(rule).toContain('export const done = false');
    const engine = files.find((f) => f.path === 'server/runtime/engine.ts')!.content;
    expect(engine).toMatch(/op\.requires\?\.length && pending\.has\(op\.id\)/);
    const m = manifest.rules.find((r) => r.id === 'INV-2')!;
    expect(m).toMatchObject({ generation: 'agent', min: 1, names: [] });
    expect(assuranceMarkdown(c, manifest, [])).toContain('requires implementation');
  });

  it('the Laravel pack refuses it the same way', () => {
    const c = compileSample(travel, 'laravel');
    const { files } = packOf(c, 'laravel', backendContent.runtime);
    const rc = contractJson(files, 'app/GoShip/contract.json');
    expect(rc.operations.find((o) => o.id === 'createBooking')?.requires).toEqual(['INV-2']);
    const rule = files.find((f) => f.path === 'app/GoShip/Rules/CreateBookingRule.php')!.content;
    expect(rule).toContain('REQUIRED before createBooking runs: INV-2');
    const req = files.find((f) => f.path === 'app/GoShip/OperationRequest.php')!.content;
    expect(req).toContain("'needs_implementation'");
  });

  it('a side effect never blocks; only a draft mark that Go Ship agrees with makes a rule ordinary', () => {
    const c = compileSample(travel, 'typescript');
    const base = c.invariants.find((v) => v.id === 'INV-2')!;
    const on = (id: string, location: string, extra: Partial<Invariant>): Invariant => ({
      ...base,
      id,
      location,
      ...extra,
    });
    const ordinary = {
      critical: false,
      drafted: { kind: 'service' as const, spec: 'sort', critical: false },
    };
    const rules = [
      on('INV-90', 'createBooking', { enforcement: 'job', critical: true }),
      // createBooking writes money: Go Ship classifies its rules critical whatever the draft says.
      on('INV-91', 'createBooking', ordinary),
      on('INV-92', 'searchFlights', ordinary),
      // Go Ship's own typed default (critical: false, no draft mark) stays required: fail closed.
      on('INV-93', 'searchFlights', { critical: false }),
    ];
    const withRules = { ...c, invariants: [...c.invariants, ...rules] };
    expect(agentRules(withRules, op(withRules, 'createBooking')).map((v) => v.id)).toEqual([
      'INV-2',
      'INV-90',
      'INV-91',
    ]);
    expect(requiredRules(withRules, op(withRules, 'createBooking')).map((v) => v.id)).toEqual([
      'INV-2',
      'INV-91',
    ]);
    expect(requiredRules(withRules, op(withRules, 'searchFlights')).map((v) => v.id)).toEqual([
      'INV-93',
    ]);
  });
});
