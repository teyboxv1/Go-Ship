/** Mutation helpers (tests only): a mutant rewrites the generated migration before it is applied. */
export type Mutate = (sql: string) => string;
export type Mutant = { name: string; mutate: Mutate; holds: (m: Mutate) => Promise<boolean> };

export const same: Mutate = (s) => s;
export const cut =
  (from: string | RegExp, to = ''): Mutate =>
  (s) => {
    const out = s.replace(from, to);
    if (out === s) throw new Error(`mutation did not apply: ${String(from)}`);
    return out;
  };
/** Drops a trigger the migration creates (and its comment). */
export const noTrigger =
  (name: string): Mutate =>
  (s) =>
    cut(new RegExp(`create trigger "${name}"[^;]+;`))(s).replace(
      new RegExp(`comment on trigger "${name}"[^;]+;`),
      '',
    );
