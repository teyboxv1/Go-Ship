/** Injected non-determinism so core stays pure and testable. */
export interface IdGenerator {
  next(prefix: string): string;
}

export const sequentialIds = (): IdGenerator => {
  let n = 0;
  return { next: (prefix) => `${prefix}_${++n}` };
};
