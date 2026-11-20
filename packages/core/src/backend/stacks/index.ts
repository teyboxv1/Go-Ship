import type { BackendTarget } from '@go-ship/schemas';
import { supabaseEmitter } from './supabase';
import { typescriptEmitter } from './typescript';
import type { StackEmitter } from './types';

/** Every stack Go Ship can generate. TypeScript (S2) and Laravel (S3) register here when built. */
const EMITTERS: StackEmitter[] = [supabaseEmitter, typescriptEmitter];

export const emitterFor = (target: BackendTarget | 'none'): StackEmitter | undefined =>
  EMITTERS.find((e) => e.id === target);

/** Stacks the stack selection may choose; anything else falls back to Supabase with a reason. */
export const availableStacks = (): BackendTarget[] => EMITTERS.map((e) => e.id);

export type { BackendAssets, StackEmitter } from './types';
export { supabaseEmitter, typescriptEmitter };
