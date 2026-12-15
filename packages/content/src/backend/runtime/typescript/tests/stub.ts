import { pending } from '../server/rules';
import type { Operation } from '../server/runtime/types';

/**
 * V1: an operation whose critical rules the app's own code must enforce (`requires`) is refused
 * (501) until server/rules/<operation>.ts is marked done. Its other cases run once it is.
 */
export const stubbed = (op: Pick<Operation, 'id' | 'requires'>) =>
  !!op.requires?.length && pending.has(op.id);
