import type { BackendTarget } from '@go-ship/schemas';
import { compileSecurityTap, SECURITY_TESTS_PATH } from '../compile/pgtap-security';
import { CONTRACT_COMPILER_VERSION } from '../contract';
import { ASSURANCE_PATH, assuranceMarkdown } from '../evidence/assurance';
import { TEST_MANIFEST_PATH, testManifest } from '../evidence/manifest';
import { SECURITY_MANIFEST_PATH, securityManifest } from '../security/manifest';
import { heldOperations, withoutHeld } from '../validate/holds';
import { DB_RULE_SUITE_PATH } from './db-rule-suite';
import { heldRoutesFile } from './held-routes';
import { laravelEmitter as laravel } from './laravel';
import { reconcileFiles } from './reconcile-files';
import { supabaseEmitter as supabase } from './supabase';
import { typescriptEmitter as typescript } from './typescript';
import type { StackEmitter } from './types';

const suiteCases = (files: { path: string; content: string }[]) => {
  const f = files.find((x) => x.path === DB_RULE_SUITE_PATH);
  return f ? (JSON.parse(f.content) as { cases: unknown[] }).cases.length : 0;
};

/**
 * Every emitter sees the contract without its held operations (C0 task 5b), whoever calls it:
 * the pack, Build Check or the CI sample scripts.
 */
const contained = (e: StackEmitter): StackEmitter => ({
  ...e,
  // Own-server stacks also list the held routes, so their tests prove nothing serves them.
  // Earlier revisions are contained the same way: no migration grants a held operation.
  files: (c, revision, assets, m) => {
    const security = securityManifest(c, e.id, revision, CONTRACT_COMPILER_VERSION);
    const files = [
      ...e.files(withoutHeld(c), revision, assets, {
        history: (m?.history ?? []).map((h) => ({ ...h, contract: withoutHeld(h.contract) })),
        held: [...heldOperations(c)],
      }),
      // C2-D: the generated security tests need the whole contract (its grants and held operations).
      ...(e.id === 'supabase'
        ? c.target === 'supabase'
          ? [{ path: SECURITY_TESTS_PATH, content: compileSecurityTap(c).sql }]
          : []
        : [heldRoutesFile(c)]),
      // C3-C1: how an existing database turns on capacity protection (plan §9.2).
      ...reconcileFiles(withoutHeld(c), e.id === 'supabase'),
      { path: SECURITY_MANIFEST_PATH, content: `${JSON.stringify(security, null, 2)}\n` },
    ];
    // C3-E: the test manifest binds these files, tests and rules to this revision.
    const manifest = testManifest({
      contract: c,
      stack: e.id,
      revision,
      compiler: CONTRACT_COMPILER_VERSION,
      files,
      // C3-F: the own-server database-rule cases count too (each is a named test).
      tests: e.testCount(withoutHeld(c)) + suiteCases(files),
      security: { path: SECURITY_MANIFEST_PATH, manifest: security },
    });
    return [
      ...files,
      { path: TEST_MANIFEST_PATH, content: `${JSON.stringify(manifest, null, 2)}\n` },
      // C3-F: what this pack enforces, holds, leaves manual, and what is still unverified.
      { path: ASSURANCE_PATH, content: assuranceMarkdown(c, manifest, [...heldOperations(c)]) },
    ];
  },
  adapters: (c) => e.adapters(withoutHeld(c)),
  phaseLines: (c, phase, n) => e.phaseLines(withoutHeld(c), phase, n),
  probes: (i) => e.probes({ ...i, contract: withoutHeld(i.contract) }),
  testCount: (c) => e.testCount(withoutHeld(c)),
});

const supabaseEmitter = contained(supabase);
const typescriptEmitter = contained(typescript);
const laravelEmitter = contained(laravel);

/** Every stack Go Ship can generate (ADR 003). */
const EMITTERS: StackEmitter[] = [supabaseEmitter, typescriptEmitter, laravelEmitter];

export const emitterFor = (target: BackendTarget | 'none'): StackEmitter | undefined =>
  EMITTERS.find((e) => e.id === target);

/** Stacks the stack selection may choose; anything else falls back to Supabase with a reason. */
export const availableStacks = (): BackendTarget[] => EMITTERS.map((e) => e.id);

export type { BackendAssets, MigrationInput, StackEmitter } from './types';
export { laravelEmitter, supabaseEmitter, typescriptEmitter };
