import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { grantedRole } from '../../access/roles';
import { ownExpr, ownerColumn, tenantPathExpr } from '../../compile/rls';
import { inputColumns } from '../../compile/rpc-parts';
import { opRoute } from '../../api/routes';
import { camel } from '../../names';
import { listQuery } from './list-query';

const USER = '{{user}}';

/** SQL that is true when the signed-in user owns the row; `{{user}}` is bound as a parameter. */
const ownSql = (c: BackendContractContent, e: ContractEntity) =>
  e.owner.via === 'self' || e.owner.via === 'relation'
    ? ownExpr(c, e).replace(/auth\.uid\(\)/g, USER)
    : null;

/** The same tenant path as the RLS policies (C0 task 6), with the viewer bound as `{{user}}`. */
const tenantSql = (c: BackendContractContent, e: ContractEntity) => {
  const sql = tenantPathExpr(
    c,
    e,
    `"${e.table}"`,
    (id) => `${id} in (select tenant_id from tenant_members where user_id = ${USER})`,
  );
  return sql === 'false' ? null : sql;
};

/**
 * The per-app data the generated TypeScript runtime reads (`server/contract.json`): tables with
 * typed columns and their rules, who owns each row (as SQL), policies per role, operations with
 * their inputs and safety settings, and status flows. Everything the engine needs, nothing else.
 */
export function runtimeContract(c: BackendContractContent) {
  return {
    // `granted` roles must be in user_roles; `signed-in` roles act on their own rows (C0).
    roles: Object.fromEntries(
      c.roles.map((r) => [r.name, grantedRole(c, r.name) ? 'granted' : 'signed-in'] as const),
    ),
    guestAllowed: c.auth.guestAllowed,
    entities: Object.fromEntries(
      c.entities.map((e) => [
        e.name,
        {
          table: e.table,
          owner: e.owner.via,
          ownerColumn: e.owner.via === 'self' ? ownerColumn(e) : null,
          tenantColumn: e.owner.via === 'tenant' ? ownerColumn(e) : null,
          ownSql: ownSql(c, e),
          tenantSql: tenantSql(c, e),
          audit: e.audit,
          columns: e.fields.map((f) => ({
            name: camel(f.column),
            field: f.name,
            column: f.column,
            type: f.type,
            ref: f.ref ?? null,
            nullable: f.nullable,
            serverOnly: f.serverOnly,
            staffOnly: f.staffOnly,
            derived: !!f.derived,
            snapshotOf: f.snapshotOf ?? null,
            enumValues: f.enumValues ?? null,
          })),
          checks: e.checks,
          exclusions: e.exclusions,
        },
      ]),
    ),
    policies: c.policies,
    operations: c.operations
      .filter((o) => o.transport === 'http')
      .map((op) => {
        const e = c.entities.find((x) => x.name === op.entities[0])!;
        const r = opRoute(c, op);
        return {
          id: op.id,
          kind: r.kind,
          method: r.method,
          path: r.path,
          entity: e.name,
          exposure: op.exposure,
          roles: op.roles,
          inputs: inputColumns(e, op).map((i) => ({ key: i.key, column: i.field.column })),
          nested: op.nested.flatMap((n) => {
            const ne = c.entities.find((x) => x.name === n.entity);
            if (!ne) return [];
            const inputs = inputColumns(ne, { ...op, input: n.input });
            return [
              {
                key: n.key,
                entity: n.entity,
                link: n.link,
                column: n.column,
                inputs: inputs.map((i) => ({ key: i.key, column: i.field.column })),
              },
            ];
          }),
          query: r.kind === 'list' ? listQuery(c, op, e) : null,
          idempotent: op.idempotent,
          rateClass: op.rateClass,
          pagination: op.pagination,
          locks: op.transaction?.locks ?? [],
          transitions: c.stateMachines
            .filter((m) => m.entity === e.name)
            .flatMap((m) =>
              m.transitions
                .filter((t) => t.operation === op.id)
                .map((t) => ({ field: m.field, ...t })),
            ),
          rules: c.invariants
            .filter((v) => v.location === op.id)
            .map((v) => `${v.id} (${v.source}): ${v.statement}`),
        };
      }),
  };
}

export type RuntimeContract = ReturnType<typeof runtimeContract>;
