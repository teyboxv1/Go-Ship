/* Shapes of server/contract.json (written by Go Ship from the Backend Contract). */

/** `granted`: the viewer must hold the role in user_roles; `signed-in`: any signed-in viewer. */
export type RoleKind = 'granted' | 'signed-in';

export interface Column {
  name: string;
  field: string;
  column: string;
  type: string;
  ref: string | null;
  nullable: boolean;
  serverOnly: boolean;
  /** Internal (cost price, margin): removed from every response until field grants (C2). */
  staffOnly: boolean;
  derived: boolean;
  snapshotOf: string | null;
  enumValues: string[] | null;
}

export interface Check {
  kind: 'range' | 'length' | 'in' | 'compare';
  column: string;
  min?: number;
  max?: number;
  values?: string[];
  op?: string;
  other?: string;
}

export interface Entity {
  table: string;
  owner: 'self' | 'relation' | 'tenant' | 'none';
  ownerColumn: string | null;
  /** The column holding the tenant (shop, vendor) for tenant-owned rows. */
  tenantColumn: string | null;
  /** SQL true when the viewer owns the row; `{{user}}` is the viewer's id. */
  ownSql: string | null;
  tenantSql: string | null;
  /** V1: a row its second person adds takes its owner from this linked row (booking → tool). */
  ownerFrom?: { column: string; entity: string; ownerColumn: string };
  audit: boolean;
  columns: Column[];
  checks: Check[];
}

export interface Policy {
  entity: string;
  action: 'read' | 'create' | 'update' | 'delete';
  role: string;
  condition: 'all' | 'own' | 'tenant' | 'none';
  /** Fixed slice the role may see (`is_published = true`). */
  where: { column: string; value: string }[];
  /** The viewer must hold `role` in user_roles (decided per policy by Go Ship). */
  checked: boolean;
  /** The columns this rule allows (read: returned; write: set). Absent = every column. */
  fields?: string[];
  /** V1: an `own` rule on another person of the row (`borrower_id`), not the owner. */
  party?: string;
  /**
   * The only operations this read serves (a calendar that shows the dates of other people's
   * bookings). Every other operation ignores it. Absent = every operation.
   */
  operations?: string[];
}

/** What a list filters on: always `where`; `filters` / `q` / `sort` from the query string. */
export interface ListQuery {
  /**
   * The list is about the signed-in person ("my tools"): SQL true for their own rows, with
   * `{{user}}` as their id. It applies on top of the read rules, whatever else they may read.
   */
  mine?: string;
  where: { column: string; value: string }[];
  /** Totals instead of rows (a dashboard): one row per group with count and sums. */
  aggregate: { sum: string[]; count: boolean; group: string[] } | null;
  filters: { key: string; column: string; type: string; match: 'eq' | 'contains' | 'range' }[];
  search: string[];
  sort: { key: string; column: string }[];
}

export interface Operation {
  id: string;
  kind: 'list' | 'create' | 'transition' | 'update' | 'delete';
  method: 'GET' | 'POST';
  path: string;
  entity: string;
  exposure: 'public' | 'authenticated' | 'internal';
  roles: string[];
  /** The caller must hold one of `roles` (decided per operation by Go Ship). */
  checkRoles: boolean;
  inputs: { key: string; column: string }[];
  /**
   * Rows written with the main row: `child` = a list of lines linked to it by `column`
   * (an order's items); `parent` = one row it points at by `column` (its delivery address).
   */
  nested: {
    key: string;
    entity: string;
    link: 'child' | 'parent';
    column: string;
    inputs: { key: string; column: string }[];
  }[];
  /**
   * C2-D: references the operation sets that its write policies do not check (an offer's listing,
   * a reservation's equipment): each must name a row the caller may read.
   */
  links: { entity: string; column: string; target: string }[];
  /** Lists only. */
  query: ListQuery | null;
  /**
   * Lists only: the list returns the signed-in person's rows, and these columns hold their id
   * (empty: the table's ownership path). The server filters with `query.mine`, made from it.
   */
  ownRows?: string[];
  /** Lists only: the names shown for linked rows (`owner_name` through `owner_id`). */
  related?: { key: string; column: string; entity: string; field: string }[];
  idempotent: boolean;
  rateClass: 'auth' | 'write' | 'search' | 'default';
  pagination: 'cursor' | 'none';
  locks: string[];
  transitions: { field: string; from: string; to: string; by: string; operation: string }[];
  rules: string[];
  /**
   * V1: critical rules only the app's own code can enforce (server/rules/<operation>.ts). Until
   * that file is marked done, the operation is refused (501): it never runs without its rules.
   */
  requires?: string[];
}

export interface RuntimeContract {
  /** The contract revision; the database ledger (goship_revisions) must be at it. */
  revision: number;
  roles: Record<string, RoleKind>;
  guestAllowed: boolean;
  entities: Record<string, Entity>;
  policies: Policy[];
  /** The roles a new account gets (decided by the project owner); absent: none. */
  signUpRoles?: string[];
  /** C3-C1: capacity and derived rules the database enforces by trigger (tests read them). */
  rules?: TriggerRules;
  operations: Operation[];
}

export interface CapacityRule {
  rules: string[];
  entity: string;
  table: string;
  link: string;
  parent: string;
  parentTable: string;
  model: 'remaining' | 'total';
  counter: string | null;
  limit: number | null;
  quantity: string | null;
  /** Where each operation sends the counted row: its own input, or one nested group. */
  writes: {
    operation: string;
    group: string | null;
    linkKey: string | null;
    quantityKey: string | null;
  }[];
}

export interface DerivedRule {
  rules: string[];
  entity: string;
  table: string;
  column: string;
  link: string;
  sourceTable: string;
  sourceColumn: string;
}

/**
 * C3-C2: a precondition the runtime checks inside the operation's transaction, before its write
 * (`preconditions.ts`). Values come from stored rows (locked) and the signed-in viewer only.
 */
export type PreconditionRule = {
  rules: string[];
  operation: string;
  table: string;
  /** The state move it guards (`from` null: every move of the operation). */
  move: { column: string; from: string | null; to: string } | null;
} & (
  | {
      form: 'count';
      child: string;
      link: string;
      where: { column: string; in: string[] } | null;
      comparator: '<' | '<=' | '>' | '>=' | '=' | '<>';
      n: number;
      /** rows: count only the rows locked for share; parent: a trigger guards the parent row. */
      lock: 'rows' | 'parent';
    }
  | {
      form: 'actor' | 'linked';
      /** key set: a create's link (already checked visible); else the stored row's column. */
      start: { column: string; key: string | null };
      steps: { table: string; column: string }[];
      test: 'is' | 'is-not' | 'in' | 'not-in';
      values: string[];
    }
);

export interface TriggerRules {
  capacity: CapacityRule[];
  derived: DerivedRule[];
  preconditions?: PreconditionRule[];
}

/** The signed-in user (or a guest): id and the roles an admin granted. */
export interface Viewer {
  id: string | null;
  roles: Set<string>;
}
