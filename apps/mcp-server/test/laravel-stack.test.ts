import { backendContent, toolProfiles } from '@go-ship/content';
import {
  allowsGuestCheckout,
  buildBackendPack,
  capabilityProfile,
  compileContract,
  laravelEmitter,
  validateContract,
} from '@go-ship/core';
import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { SAMPLES, type Sample } from '../../../packages/core/src/backend/test-fixtures';

/*
 * The generated Laravel backend for every sample: models never open mass assignment, every
 * operation has a throttled route, rule classes are registered, and the pack uses the Laravel
 * phases, skills and Sanctum adapters. Its Pest suite runs on PHP 8.4 + Postgres 16 in CI
 * (the `laravel` job), since PHP is not part of `pnpm test`.
 */

function contractOf(s: Sample): BackendContractContent {
  return validateContract(
    compileContract({
      spec: s.spec,
      caps: capabilityProfile(s.blueprint, s.spec, null),
      selection: { target: 'laravel', reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
}

describe('generated Laravel backend', () => {
  for (const s of SAMPLES)
    it(`is complete and safe by construction (${s.name})`, () => {
      const c = contractOf(s);
      const files = laravelEmitter.files(c, 1, backendContent.runtime);
      const at = (p: string) => files.find((f) => f.path === p)?.content ?? '';
      const runtime = JSON.parse(at('app/GoShip/contract.json'));

      for (const [name, e] of Object.entries<{ model: string }>(runtime.entities)) {
        const cls = e.model.replace('App\\Models\\', '');
        expect(at(`app/Models/${cls}.php`), name).toMatch(/use HasUuids;[\s\S]*\$fillable = \[/);
        expect(at(`app/Policies/${cls}Policy.php`), name).toContain('Access::scope');
      }
      expect(files.some((f) => /\$guarded\s*=\s*\[\s*\]/.test(f.content))).toBe(false);

      const routes = at('routes/api.php');
      for (const op of runtime.operations as { id: string; rateClass: string }[])
        expect(routes).toContain(
          `->defaults('operation', '${op.id}')->middleware('throttle:goship-${op.rateClass}')`,
        );

      const registry = at('app/GoShip/Rules/Registry.php');
      for (const [, cls] of registry.matchAll(/=> (\w+)::class/g))
        expect(at(`app/GoShip/Rules/${cls}.php`)).toContain('public const DONE = false;');

      const sql = at('database/migrations/sql/2000_01_01_000011_goship_r1_baseline.sql');
      expect(sql).toContain('public.users(id)');
      expect(sql).not.toMatch(/auth\.(uid|users)/);
      expect(at('database/migrations/2000_01_01_000011_goship_r1_baseline.php')).toContain(
        'use Illuminate\\Database\\Migrations\\Migration;',
      );
      expect(at('database/migrations/2000_01_01_000011_goship_r1_baseline.php')).toContain(
        "DB::unprepared((string) file_get_contents(__DIR__.'/sql/2000_01_01_000011_goship_r1_baseline.sql'));",
      );
      expect(sql).toContain('insert into public.goship_revisions');
      expect(at('tests/Feature/BackendContractTest.php')).toContain(
        "a user never sees another user's rows",
      );
    });

  it('ships Laravel phases, skills and Sanctum adapters in the pack', () => {
    const c = contractOf(SAMPLES.find((s) => s.name === 'clinic')!);
    const pack = buildBackendPack({
      contract: c,
      content: backendContent,
      tool: toolProfiles.find((t) => t.id === 'claude-code')!,
      projectName: 'Clinic',
      revision: 1,
    });
    expect(pack.blocked).toEqual([]);
    const text = pack.phases.map((p) => p.markdown).join('\n');
    expect(text).toContain('./vendor/bin/pest');
    expect(text).toContain("fetch('/sanctum/csrf-cookie'");
    expect(text).toContain('database/migrations/sql/2000_01_01_000011_goship_r1_baseline.sql');
    expect(pack.files.some((f) => f.content.includes('app/GoShip/Rules/'))).toBe(true);
    const adapters = laravelEmitter.adapters(c);
    expect(adapters.filter((a) => a.call.includes("method: 'POST'"))).not.toHaveLength(0);
    for (const a of adapters.filter((x) => x.call.includes("method: 'POST'")))
      expect(a.call).toContain('X-XSRF-TOKEN');
  });
});
