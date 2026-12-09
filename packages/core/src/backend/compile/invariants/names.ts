import { fnv } from '../../migrate/ledger';

/** Postgres keeps 63 bytes of a name: a longer one is cut with a stable hash, never truncated blind. */
export const ident = (name: string) =>
  name.length <= 63 ? name : `${name.slice(0, 54)}_${fnv(name, 0x811c9dc5)}`;

/** The marker every invariant artifact carries (plan §5): `goship:INV-1 goship:INV-3`. */
export const marker = (ids: string[]) => ids.map((i) => `goship:${i}`).join(' ');
