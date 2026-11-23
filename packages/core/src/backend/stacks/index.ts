import type { BackendTarget } from '@go-ship/schemas';
import { laravelEmitter } from './laravel';
import { supabaseEmitter } from './supabase';
import { typescriptEmitter } from './typescript';
import type { StackEmitter } from './types';

/** Every stack Go Ship can generate (ADR 003). */
const EMITTERS: StackEmitter[] = [supabaseEmitter, typescriptEmitter, laravelEmitter];

export const emitterFor = (target: BackendTarget | 'none'): StackEmitter | undefined =>
  EMITTERS.find((e) => e.id === target);

/** Stacks the stack selection may choose; anything else falls back to Supabase with a reason. */
export const availableStacks = (): BackendTarget[] => EMITTERS.map((e) => e.id);

export type { BackendAssets, StackEmitter } from './types';
export { laravelEmitter, supabaseEmitter, typescriptEmitter };
