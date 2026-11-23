import { backendContent, toolProfiles } from '@go-ship/content';
import {
  allowsGuestCheckout,
  backendBundle,
  buildBackendPack,
  capabilityProfile,
  compileContract,
  validateContract,
} from '@go-ship/core';
import type { BackendTarget } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from '../../../packages/core/src/backend/test-fixtures';

/*
 * S4: each stack's pack carries its own files, skills, security rules and phases, ends with the
 * optional deploy phase for its hosting, and the ZIP README names the stack, why, and its tests.
 */
const sample = SAMPLES.find((s) => s.name === 'clinic')!;
const tool = toolProfiles.find((t) => t.id === 'claude-code')!;

const packFor = (target: BackendTarget, language: 'en' | 'ar' = 'en') =>
  buildBackendPack({
    contract: validateContract(
      compileContract({
        spec: sample.spec,
        caps: capabilityProfile(sample.blueprint, sample.spec, null),
        selection: {
          target,
          ...(target === 'typescript' ? { variant: 'hono' as const } : {}),
          reasons: [`Reason for ${target}.`],
          blocked: [],
        },
        guestAllowed: allowsGuestCheckout(sample.blueprint),
        draft: sample.draft,
      }),
    ),
    content: backendContent,
    tool,
    projectName: 'Clinic',
    revision: 1,
    language,
  });

const CASES = [
  {
    target: 'supabase',
    cmd: 'supabase test db',
    file: 'supabase/tests/',
    host: /Vercel/,
    noLeak: /vendor\/bin\/pest/,
  },
  {
    target: 'typescript',
    cmd: 'npx vitest run tests',
    file: 'server/runtime/',
    host: /Neon/,
    noLeak: /row-level security/,
  },
  {
    target: 'laravel',
    cmd: './vendor/bin/pest',
    file: 'app/GoShip/',
    host: /Laravel Cloud|Forge/,
    noLeak: /row-level security/,
  },
] as const;

describe('stack-aware backend pack and ZIP (S4)', () => {
  for (const c of CASES)
    it(`${c.target}: files, skills, rules, deploy phase and README`, () => {
      const pack = packFor(c.target);
      expect(pack.blocked).toEqual([]);
      expect(pack.stack).toMatchObject({ target: c.target, reasons: [`Reason for ${c.target}.`] });
      expect(pack.stack.testCommand).toContain(c.cmd);
      expect(pack.files.some((f) => f.path.startsWith(c.file))).toBe(true);
      expect(pack.files.some((f) => /^\.claude\/skills\/.+\/SKILL\.md$/.test(f.path))).toBe(true);

      const text = pack.phases.map((p) => p.markdown).join('\n');
      expect(text).toContain('## Security rules');
      expect(text).toContain(c.cmd);
      const deploy = pack.phases.at(-1)!;
      expect(deploy.id).toBe('deploy');
      expect(deploy.markdown).toMatch(c.host);
      expect(deploy.markdown).toMatch(/health/i);
      expect(deploy.markdown).toMatch(/Environment variables to set on the host/);
      // The "Do not" list belongs to this stack.
      const doNot = pack.phases[0]!.markdown.split('## Do not')[1]!.split('## Done when')[0]!;
      expect(doNot).not.toMatch(c.noLeak);

      const zip = backendBundle(pack, 'Clinic', tool.name);
      const readme = zip[0]!.content;
      expect(readme).toContain(`## Your backend: ${pack.stack.label}`);
      expect(readme).toContain(`- Reason for ${c.target}.`);
      expect(readme).toContain(`run \`${pack.stack.testCommand}\``);
      expect(zip.filter((e) => e.path.startsWith('backend-phases/')).at(-1)!.path).toMatch(
        /go-live/i,
      );
    });

  it('the stack label follows the project language; a TypeScript server names its variant', () => {
    expect(packFor('laravel', 'ar').stack.label).toMatch(/Laravel/);
    expect(packFor('laravel', 'ar').stack.label).not.toBe(packFor('laravel').stack.label);
    expect(packFor('typescript').stack.variant).toBe('hono');
    expect(packFor('typescript').stack.options.map((o) => o.target)).toEqual([
      'supabase',
      'typescript',
      'laravel',
    ]);
    expect(packFor('typescript').stack.canChange).toBe(false);
  });
});
