import { BackendContractContentSchema, type BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import fixture from '../__fixtures__/v1/toollib-contract.json';
import { handoff } from './rule-handoff';

const ts = BackendContractContentSchema.parse(fixture);
const rule = (c: BackendContractContent, id: string) =>
  handoff(
    c,
    c.invariants.find((v) => v.id === id)!,
  );

describe('business-rule handoff lines (V1)', () => {
  it('say who builds each rule and what happens until then', () => {
    expect(rule(ts, 'INV-12')).toMatch(
      /You build it in `server\/rules\/get-tool-availability\.ts`: getToolAvailability answers 501 needs_implementation/,
    );
    expect(rule(ts, 'INV-13')).toMatch(/runs after the action and never blocks it/);
    expect(rule(ts, 'INV-14')).toMatch(/could not place it \(signInMember is not an action/);
    const laravel = { ...ts, target: 'laravel' as const };
    expect(rule(laravel, 'INV-12')).toMatch(/app\/GoShip\/Rules\/GetToolAvailabilityRule\.php/);
    expect(rule({ ...ts, target: 'supabase' }, 'INV-12')).toMatch(/is held \(not generated\)/);
  });
});
