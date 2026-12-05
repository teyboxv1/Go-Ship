import type { BackendTarget } from '@go-ship/schemas';
import { heldOperations, withoutHeld } from '../validate/holds';
import { heldRoutesFile } from './held-routes';
import { laravelEmitter as laravel } from './laravel';
import { supabaseEmitter as supabase } from './supabase';
import { typescriptEmitter as typescript } from './typescript';
import type { StackEmitter } from './types';

/**
 * Every emitter sees the contract without its held operations (C0 task 5b), whoever calls it:
 * the pack, Build Check or the CI sample scripts.
 */
const contained = (e: StackEmitter): StackEmitter => ({
  ...e,
  // Own-server stacks also list the held routes, so their tests prove nothing serves them.
  // Earlier revisions are contained the same way: no migration grants a held operation.
  files: (c, revision, assets, m) => [
    ...e.files(withoutHeld(c), revision, assets, {
      history: (m?.history ?? []).map((h) => ({ ...h, contract: withoutHeld(h.contract) })),
      held: [...heldOperations(c)],
    }),
    ...(e.id === 'supabase' ? [] : [heldRoutesFile(c)]),
  ],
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
