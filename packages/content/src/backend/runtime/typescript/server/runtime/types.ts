/* Shapes of server/contract.json (written by Go Ship from the Backend Contract). */

export type Auth = 'anonymous' | 'user' | 'staff' | 'admin';

export interface Column {
  name: string;
  field: string;
  column: string;
  type: string;
  ref: string | null;
  nullable: boolean;
  serverOnly: boolean;
  /** Seen only by staff (cost price, margin): removed from every other response. */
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
}

/** What a list filters on: always `where`; `filters` / `q` / `sort` from the query string. */
export interface ListQuery {
  where: { column: string; value: string }[];
  /** Totals instead of rows (a dashboard): one row per group with count and sums. */
  aggregate: { sum: string[]; count: boolean; group: string[] } | null;
  filters: { key: string; column: string; type: string; match: 'eq' | 'contains' | 'range' }[];
  search: string[];
  sort: { key: string; column: string }[];
}

export interface Operation {
  id: string;
  kind: 'list' | 'create' | 'transition' | 'update';
  method: 'GET' | 'POST';
  path: string;
  entity: string;
  exposure: 'public' | 'authenticated' | 'internal';
  roles: string[];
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
  /** Lists only. */
  query: ListQuery | null;
  idempotent: boolean;
  rateClass: 'auth' | 'write' | 'search' | 'default';
  pagination: 'cursor' | 'none';
  locks: string[];
  transitions: { field: string; from: string; to: string; by: string; operation: string }[];
  rules: string[];
}

export interface RuntimeContract {
  roles: Record<string, Auth>;
  guestAllowed: boolean;
  entities: Record<string, Entity>;
  policies: Policy[];
  operations: Operation[];
}

/** The signed-in user (or a guest): id and the roles an admin granted. */
export interface Viewer {
  id: string | null;
  roles: Set<string>;
}
