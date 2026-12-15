import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { ANON } from '../../access/needs';
import { grantedRole, operationChecksRoles, policyChecksRole, SIGNED_IN } from '../../access/roles';
import { hiddenColumns } from '../../compile/grant-columns';
import { ownExpr, ownerColumn, tenantPathExpr } from '../../compile/rls';
import { linkedRows } from '../../compile/linked-rows';
import { inputColumns } from '../../compile/rpc-parts';
import { opRoute } from '../../api/routes';
import { camel } from '../../names';
import { servedOperations } from '../operation-scope';
import { listQuery } from './list-query';
import { mine, reads } from './runtime-reads';
import { requiredRules } from '../../rules/agent';
import { requirementLine, requirementsOf, requiredRequirements } from '../../rules/requirements';
import { locationOps } from '../../rules/critical';
import { compiledServerRules, runtimeRules } from './runtime-rules';
import { ownerFrom } from '../../grants/party';

const USER = '{{user}}';

/** V1: where a row added by its second person takes its owner (only when such a rule exists). */
function partyOwner(c: BackendContractContent, e: ContractEntity) {
  const party = c.policies.find((p) => p.entity === e.name && p.action === 'create' && p.party);
  const from = party?.party ? ownerFrom(c, e, party.party) : null;
  return from ? { ownerFrom: from } : {};
}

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
 * Who may request an operation in the runtimes. C2-C: a public query that confirmed grants decide
 * is for anyone (its grants cover signed-out visitors, so the row policies decide), as the
 * Supabase table API serves it; every other operation keeps its roles.
 */
const runtimeRoles = (
  c: BackendContractContent,
  op: BackendContractContent['operations'][number],
) =>
  op.kind === 'query' &&
  op.exposure === 'public' &&
  c.validation.some((f) => f.code === 'grant-enforced' && f.subject === op.id) &&
  c.policies.some((p) => p.grant && p.role === ANON && p.entity === op.entities[0])
    ? [...op.roles, SIGNED_IN]
    : op.roles;

/**
 * The per-app data the generated TypeScript runtime reads (`server/contract.json`): tables with
 * typed columns and their rules, who owns each row (as SQL), policies per role, operations with
 * their inputs and safety settings, and status flows. Everything the engine needs, nothing else.
 */
export function runtimeContract(c: BackendContractContent) {
  const compiled = compiledServerRules(c);
  const rules = runtimeRules(c);
  return {
    // The roles a new account gets (the owner's registration decision), for the tests.
    ...(c.signUp ? { signUpRoles: c.signUp.roles } : {}),
    // `granted` roles must be in user_roles; `signed-in` roles act on their own rows (C0).
    // C2-C: a role a confirmed grant names is `granted`; "any signed-in user" is `@signed-in`.
    roles: Object.fromEntries([
      ...c.roles.map((r) => [r.name, grantedRole(c, r.name) ? 'granted' : 'signed-in'] as const),
      ...(c.policies.some((p) => p.role === SIGNED_IN) ? [[SIGNED_IN, 'signed-in'] as const] : []),
    ]),
    guestAllowed: c.auth.guestAllowed,
    entities: Object.fromEntries(
      c.entities.map((e) => {
        const hidden = hiddenColumns(c, e);
        return [
          e.name,
          {
            table: e.table,
            owner: e.owner.via,
            ownerColumn: e.owner.via === 'self' ? ownerColumn(e) : null,
            tenantColumn: e.owner.via === 'tenant' ? ownerColumn(e) : null,
            ownSql: ownSql(c, e),
            tenantSql: tenantSql(c, e),
            ...partyOwner(c, e),
            audit: e.audit,
            columns: e.fields.map((f) => ({
              name: camel(f.column),
              field: f.name,
              column: f.column,
              type: f.type,
              ref: f.ref ?? null,
              nullable: f.nullable,
              serverOnly: f.serverOnly,
              // Hidden from every answer: staff-only, or outside every read grant's fields (C2-C).
              staffOnly: hidden.has(f.column),
              derived: !!f.derived,
              snapshotOf: f.snapshotOf ?? null,
              enumValues: f.enumValues ?? null,
            })),
            checks: e.checks,
            exclusions: e.exclusions,
          },
        ];
      }),
    ),
    // C2 remediation: the role check per policy and per operation (never one switch per role).
    // A read made for one list (a calendar's dates) names it: no other list may use it.
    policies: c.policies.map((p) => {
      const operations = servedOperations(c, p);
      return {
        ...p,
        checked: policyChecksRole(c, p),
        ...(operations ? { operations } : {}),
      };
    }),
    // C3-C1: capacity and derived rules the database enforces (their suites prove it). Only when
    // one ships, so an app without them (travel while withheld) is byte-identical to before.
    // C3-C2: and the preconditions the runtimes check before an operation's write.
    ...(rules.capacity.length || rules.derived.length || rules.preconditions ? { rules } : {}),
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
          roles: runtimeRoles(c, op),
          checkRoles: operationChecksRoles(c, { id: op.id, roles: runtimeRoles(c, op) }),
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
          // C2-D: references its write policies do not check (each must be a row the caller reads).
          links: linkedRows(c, op).map((l) => ({
            entity: l.entity,
            column: l.column,
            target: l.target,
          })),
          query: r.kind === 'list' ? { ...listQuery(c, op, e), ...mine(c, op, e) } : null,
          ...reads(c, op),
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
          // A rule the database already enforces (C3-C1 capacity, derived) is no TODO.
          // Then the spec's own requirements for it: the edge cases the server must refuse.
          rules: [
            ...c.invariants
              .filter((v) => locationOps(c, v).some((o) => o.id === op.id) && !compiled.has(v.id))
              .map((v) => `${v.id} (${v.source}): ${v.statement}`),
            ...requirementsOf(c, op).map(requirementLine),
          ],
          // V1 (option B): critical rules the agent writes; the runtime refuses the operation
          // (501) until its rule file is done. Left out when empty (earlier packs unchanged).
          ...required(c, op),
        };
      }),
  };
}

export type RuntimeContract = ReturnType<typeof runtimeContract>;

function required(c: BackendContractContent, op: BackendContractContent['operations'][number]) {
  const ids = [...requiredRules(c, op).map((v) => v.id), ...requiredRequirements(c, op)];
  return ids.length ? { requires: ids } : {};
}
