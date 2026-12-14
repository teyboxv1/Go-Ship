import { backendContent } from '@go-ship/content';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BackendContractContent, BackendTarget, TestManifest } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { c3bEvidence } from '../rules/c3b-evidence';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { workshop } from '../test-fixtures-effects';
import { typedSample } from '../test-fixtures-typed';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { releaseRuns } from '../test-release-matrix';
import { isCritical } from '../typing/critical';
import { heldOperations } from '../validate/holds';
import { invariantPlan } from '../compile/invariants';
import { withoutHeld } from '../validate/holds';
import { applicationEvidence } from './evaluate';
import { fileRole } from './files';

const DB_KINDS = new Set(['unique', 'check', 'exclusion', 'reference', 'immutable', 'transition']);
import { packOf, snapshotOf } from './test-evidence';

/*
 * T-INV-2 (fix plan §C3, C3-E part): the coverage gate on every fixture and stack.
 *  1. A rule the manifest calls bound has a shipped artifact and generated tests carrying its tag.
 *  2. Every typed database rule the release logic counts as enforced is bound on Supabase.
 *  3. A contract with any critical rule not bound, or any held operation, never reads
 *     checks_reported, even for a perfect run of every generated test (it stays blocked).
 *  4. The coverage itself is pinned (__fixtures__/c3-e/coverage.json): a change is deliberate.
 * C3-F: every typed database rule a stack compiles (its marker ships in that stack's migrations)
 * is bound on that stack, by exact test names that are unique identities; the rest stay
 * held / unsupported with their reason, and keep the contract blocked.
 */

type Run = { key: string; contract: BackendContractContent; stack: BackendTarget };
const OWN_SERVER = [...SAMPLES, ...UNFAMILIAR, workshop].flatMap((s) =>
  (['typescript', 'laravel'] as const).flatMap((stack) => [
    { key: `${s.name}:${stack}`, contract: compileSample(s, stack), stack },
    { key: `${s.name}-typed:${stack}`, contract: compileSample(typedSample(s), stack), stack },
  ]),
);
const RUNS: Run[] = [
  ...releaseRuns().map((r) => ({
    key: `${r.name}:supabase`,
    contract: r.contract,
    stack: 'supabase' as const,
  })),
  ...OWN_SERVER,
];
const packs = RUNS.map((r) => ({ ...r, ...packOf(r.contract, r.stack, backendContent.runtime) }));

/** A run in which every test the manifest expects passed, for this revision. */
function perfectRun(m: TestManifest): string {
  const names = [
    `${m.revisionTag} revision`,
    ...m.rules.flatMap((r) => [
      ...r.names,
      // Distinct API test names: copies of one name never make up a count (C3-F).
      ...Array.from({ length: r.min }, (_, i) => `${r.tag} API case ${i + 1}`),
    ]),
  ];
  const fill = Array.from({ length: m.tests }, (_, i) => `case ${i}`);
  return [...names, ...fill].map((n, i) => `ok ${i + 1} - ${n}`).join('\n');
}

describe('T-INV-2 coverage gate (C3-E)', () => {
  it('covers every fixture on its stacks', () => {
    expect(packs.length).toBe(24 + OWN_SERVER.length);
  });

  it('a bound rule ships its artifact and tests that carry its tag', () => {
    for (const p of packs)
      for (const r of p.manifest.rules.filter((x) => x.generation === 'bound')) {
        expect(r.names.length + r.min, p.key).toBeGreaterThan(0);
        expect(new Set(r.names).size, `${p.key} ${r.id} names are identities`).toBe(r.names.length);
        const shipped = p.files.map((f) => f.content).join('\n');
        expect(shipped, `${p.key} ${r.id}`).toMatch(
          new RegExp(`goship:${r.id}(?![0-9])|"${r.id}"`),
        );
        for (const n of r.names)
          expect(
            shipped.includes(n.replace(/'/g, "''")) || shipped.includes(JSON.stringify(n)),
            `${p.key} ${n}`,
          ).toBe(true);
      }
  });

  it('every typed database rule the release counts as enforced is bound on Supabase', () => {
    for (const p of packs.filter((x) => x.stack === 'supabase'))
      for (const v of p.contract.invariants.filter((x) => isCritical(p.contract, x)))
        if (c3bEvidence(p.contract, v).ok)
          expect(p.manifest.rules.find((r) => r.id === v.id)?.generation, `${p.key} ${v.id}`).toBe(
            'bound',
          );
  });

  it('C3-F: every typed database rule a server stack compiles is bound on it', () => {
    let bound = 0;
    for (const p of packs.filter((x) => x.stack !== 'supabase'))
      for (const a of invariantPlan(withoutHeld(p.contract)).artifacts) {
        if (!DB_KINDS.has(a.kind)) continue;
        const migrations = p.files.filter((f) => fileRole(f.path) === 'migration');
        for (const id of a.ids)
          if (migrations.some((f) => new RegExp(`goship:${id}(?![0-9])`).test(f.content))) {
            expect(p.manifest.rules.find((r) => r.id === id)?.generation, `${p.key} ${id}`).toBe(
              'bound',
            );
            bound += 1;
          }
      }
    expect(bound).toBeGreaterThan(0);
  });

  it('no contract with an unbound critical rule or a held operation reads checks_reported', () => {
    for (const p of packs) {
      const held = [...heldOperations(p.contract)];
      const e = applicationEvidence({
        manifest: p.manifest,
        snapshot: snapshotOf(p.files),
        output: perfectRun(p.manifest),
        source: { kind: 'pasted' },
        artifacts: 'validated',
        held,
      });
      // V1: a rule the coding agent implements counts once its own [INV-n] tests passed.
      const counts = (g: string) => g === 'bound' || g === 'agent';
      const open = held.length > 0 || p.manifest.rules.some((r) => !counts(r.generation));
      expect(e.readiness.state, p.key).toBe(open ? 'blocked' : 'checks_reported');
      for (const r of e.rules)
        expect(r.state === 'reported', `${p.key} ${r.id}`).toBe(
          counts(p.manifest.rules.find((x) => x.id === r.id)!.generation),
        );
    }
  });

  it('matches the pinned coverage (bound / unbound / held / unsupported / agent per run and stack)', () => {
    const got = Object.fromEntries(
      packs.map((p) => [
        p.key,
        Object.fromEntries(
          (['bound', 'unbound', 'held', 'unsupported', 'agent'] as const).map((g) => [
            g,
            p.manifest.rules.filter((r) => r.generation === g).map((r) => r.id),
          ]),
        ),
      ]),
    );
    const pinned = JSON.parse(
      readFileSync(join(__dirname, '../__fixtures__/c3-e/coverage.json'), 'utf8'),
    ) as unknown;
    expect(got).toEqual(pinned);
  });
});
