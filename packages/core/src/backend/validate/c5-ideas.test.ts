import { ContractDraftAiCallSchema, type ContractTarget } from '@go-ship/schemas';
import { backendContent, findToolProfile } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import services from '../__fixtures__/v1/home-services-draft.json';
import procurement from '../__fixtures__/v1/procurement-draft.json';
import { allowsGuestCheckout } from '../../prompt/conflicts';
import { capabilityProfile } from '../capabilities';
import { compileContract } from '../contract';
import { decisionViews } from '../decisions';
import { buildBackendPack } from '../pack';
import { bp, type Sample } from '../test-fixture-helpers';
import { validateContract } from '.';

/*
 * V1 (C5): two unfamiliar ideas, drafted offline as the AI would (no paid calls). Before C5 both
 * were blocked or held on every stack for reasons the own-server stacks do not have.
 */

type Fx = typeof services;
const sample = (x: Fx): Sample => ({
  name: x.name,
  blueprint: bp(x.summary, x.features),
  spec: x.spec as Sample['spec'],
  draft: ContractDraftAiCallSchema.parse(x.draft),
});
const build = (x: Fx, target: ContractTarget) => {
  const s = sample(x);
  const c = validateContract(
    compileContract({
      spec: s.spec,
      caps: capabilityProfile(s.blueprint, s.spec, null),
      selection: { target, reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
  const pack = buildBackendPack({
    contract: c,
    content: backendContent,
    tool: findToolProfile('claude-code')!,
    projectName: x.name,
    revision: 1,
  });
  return { c, pack, held: pack.held.map((h) => h.subject) };
};

describe('home services (price copied at booking, provider fills on the server)', () => {
  it.each(['typescript', 'laravel'] as const)('%s: builds, and the price trigger ships', (t) => {
    const { pack, held } = build(services as Fx, t);
    expect(pack.blocked).toEqual([]);
    expect(held).toEqual(['browseServices']); // waits for the owner's answer on providers
    const sql = pack.files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content);
    expect(sql.some((s) => s.includes('goship:INV-2'))).toBe(true);
  });
  it('supabase is unchanged: no rule file can fill the provider, so it stays blocked', () => {
    expect(build(services as Fx, 'supabase').pack.blocked.length).toBeGreaterThan(0);
  });
});

describe('procurement (stock taken in one transaction, Item is a catalog)', () => {
  it.each(['typescript', 'laravel'] as const)(
    '%s: builds; only the untyped stock rule holds',
    (t) => {
      const { pack, held } = build(procurement as Fx, t);
      expect(pack.blocked).toEqual([]);
      // R5 is a `transaction` rule no kind types: held (fail closed) on every stack.
      expect(held).toEqual(['receivePurchaseRequest']);
    },
  );
  it('supabase holds it the same way', () => {
    expect(build(procurement as Fx, 'supabase').held).toContain('receivePurchaseRequest');
  });
  it('Item is not a line of something: its name is not a copy of the company name', () => {
    const { c } = build(procurement as Fx, 'typescript');
    const name = c.entities.find((e) => e.name === 'Item')!.fields.find((f) => f.name === 'name')!;
    expect(name.snapshotOf).toBeUndefined();
    expect(name.serverOnly).toBeFalsy();
  });
  it('`via` naming the own owner column (a user id) is the owner path', () => {
    const { c } = build(procurement as Fx, 'typescript');
    expect(decisionViews(c as never).filter((d) => d.state === 'unsupported')).toEqual([]);
  });
});
