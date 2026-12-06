import { backendContent, toolProfiles } from '@go-ship/content';
import {
  allowsGuestCheckout,
  buildBackendPack,
  capabilityProfile,
  compileContract,
  validateContract,
} from '@go-ship/core';
import { describe, expect, it } from 'vitest';
import { SAMPLES, travel, type Sample } from '../../../packages/core/src/backend/test-fixtures';

const lovable = toolProfiles.find((t) => t.id === 'lovable')!;

function packOf(s: Sample, tool = lovable) {
  const caps = capabilityProfile(s.blueprint, s.spec, null);
  const contract = validateContract(
    compileContract({
      spec: s.spec,
      caps,
      selection: { target: 'supabase', reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
  return {
    contract,
    pack: buildBackendPack({
      contract,
      content: backendContent,
      tool,
      projectName: s.name,
      revision: 1,
    }),
  };
}

describe('Phase 2 — backend pack (B3)', () => {
  for (const s of SAMPLES)
    it(`${s.name}: valid OpenAPI, phases within the tool budget, every rule documented`, () => {
      const { contract, pack } = packOf(s);
      expect(pack.blocked).toEqual([]);
      expect(pack.apiProblems).toEqual([]);
      const paths = pack.files.map((f) => f.path);
      expect(paths).toEqual(
        expect.arrayContaining([
          'supabase/migrations/20000101000011_goship_r1_baseline.sql',
          'goship/preflight/installed.sql',
          'goship/adopt/r1.sql',
          'supabase/tests/backend_contract.test.sql',
          'docs/backend-contract.md',
          'docs/openapi.json',
          '.claude/skills/authorization/SKILL.md',
        ]),
      );
      expect(paths.filter((p) => p.endsWith('SKILL.md'))).toHaveLength(6);
      for (const p of pack.phases)
        expect(p.markdown.length).toBeLessThanOrEqual(lovable.promptStyle.maxChars);
      const doc = pack.files.find((f) => f.path === 'docs/backend-contract.md')!.content;
      for (const r of s.spec.rules) expect(doc).toContain(`| ${r.id} |`);
      expect(doc).toContain('erDiagram');
      // Every OpenAPI operation traces back to an operation in the contract.
      const api = JSON.parse(pack.files.find((f) => f.path === 'docs/openapi.json')!.content);
      const ids = Object.values(api.paths).flatMap((item) =>
        Object.values(item as object).map((o) => o.operationId),
      );
      expect(ids.every((id) => contract.operations.some((o) => o.id === id))).toBe(true);
    });

  it('keeps internal operations out of the API and the adapters', () => {
    const { pack } = packOf(travel);
    const api = pack.files.find((f) => f.path === 'docs/openapi.json')!.content;
    expect(api).not.toContain('handlePaymentWebhook');
    const connect = pack.phases.find((p) => p.id === 'connect')!.markdown;
    expect(connect).not.toContain('handle_payment_webhook');
    expect(connect).toContain("supabase.rpc('create_booking'");
  });

  it('adds only the controls this app needs', () => {
    const travelFlows = packOf(travel).pack.phases.find((p) => p.id === 'flows')!.markdown;
    expect(travelFlows).toContain('**Verified payment webhooks** (ASVS V2, V13 · API10)');
    const barber = packOf(SAMPLES.find((x) => x.name === 'barber')!).pack;
    expect(barber.phases.map((p) => p.markdown).join('\n')).not.toContain(
      'Verified payment webhooks',
    );
  });

  it('makes no prompts while a validation check fails (gate G1)', () => {
    const { contract } = packOf(travel);
    const broken = {
      ...contract,
      validation: [
        ...contract.validation,
        { pass: 7, code: 'unguarded', status: 'failed' as const, message: 'x', subject: '' },
      ],
    };
    const pack = buildBackendPack({
      contract: broken,
      content: backendContent,
      tool: lovable,
      projectName: 't',
      revision: 1,
    });
    expect(pack.phases).toEqual([]);
    expect(pack.blocked.map((b) => b.code)).toEqual(['unguarded']);
    expect(pack.files.map((f) => f.path)).toEqual(['docs/backend-contract.md']);
  });

  it('cuts long lists to fit a small tool budget, pointing to the contract document', () => {
    const tiny = { ...lovable, promptStyle: { ...lovable.promptStyle, maxChars: 2500 } };
    const { pack } = packOf(travel, tiny);
    const ops = pack.phases.find((p) => p.id === 'operations')!.markdown;
    expect(ops.length).toBeLessThan(lovable.promptStyle.maxChars);
  });
});
