import type { BackendContractContent } from '@go-ship/schemas';
import type { Identity } from '../compile/identity';
import type { MigrationStack } from './versions';

export type C = BackendContractContent;

/** How one stack turns a revision into SQL. */
export interface StackSql {
  stack: MigrationStack;
  identity: Identity;
  /** The revision's whole SQL (tables, access, functions…): every statement safe to run again. */
  full(c: C): string;
  /** Only the tables, rules, indexes and triggers (no policy, grant or function). */
  structure(c: C): string;
}

/**
 * Revisions compiled before C0 containment (b5.4 and earlier) granted access C0 removed: a
 * migration never applies their access, only their structure. The next contained revision's
 * delta applies its own (contained) access and removes the old.
 */
export const contained = (c: C) => !/^b(?:[0-4]\.\d+|5\.[0-4])$/.test(c.compilerVersion);

/** One recorded revision of this stack, as the pack ships it (held operations left out). */
export interface Rev {
  revision: number;
  contract: C;
  /** Operations of this revision that are held (C0): not generated. */
  held: string[];
}

export interface ChainContext {
  sql: StackSql;
  /** Every table any recorded revision of this stack had (their presence = a Go Ship database). */
  tables: string[];
  /** Every recorded revision of this stack (owners of Go Ship-named access objects). */
  owners: Array<C & { revision: number }>;
}
