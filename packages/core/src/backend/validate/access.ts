import type { ValidationFinding } from '@go-ship/schemas';
import { camel } from '../names';
import { OWNED_NAME, clone, finding, okIfEmpty, type Pass } from './finding';

/**
 * Pass 4 — broken object-level authorization: every non-public operation names its roles, every
 * personal record has an owner, and no public command writes someone's owned rows.
 */
export const objectAccess: Pass = (c) => {
  const out: ValidationFinding[] = [];
  for (const o of c.operations.filter(
    (x) => x.exposure !== 'public' && x.exposure !== 'internal' && !x.roles.length,
  ))
    out.push(
      finding(4, 'op-roles', 'judgment', `${o.id} is for signed-in users but names no role.`, o.id),
    );
  if (c.capabilities.identity.level !== 'none')
    for (const e of c.entities.filter(
      (x) => x.kind === 'core' && x.owner.via === 'none' && OWNED_NAME.test(x.name),
    ))
      out.push(
        finding(
          4,
          'no-owner',
          'judgment',
          `Who owns each ${e.name}? Without an owner every signed-in user could read all of them.`,
          e.name,
        ),
      );
  // The owner column holds the signed-in user's id: anything but a uuid breaks every own-row check.
  for (const e of c.entities.filter((x) => x.owner.via === 'self' || x.owner.via === 'tenant')) {
    const col = /\.(\w+)$/.exec(e.owner.path.split('→')[0]!.trim())?.[1];
    const f = e.fields.find((x) => x.column === col);
    if (f && f.type !== 'uuid' && f.type !== 'ref')
      out.push(
        finding(
          4,
          'owner-type',
          'failed',
          `${e.name}.${f.name} holds the owner but is ${f.type}, not a user id (uuid).`,
          e.name,
        ),
      );
  }
  // Personal data (emails, phones, names) read by every user or guest is a leak, not a catalog.
  for (const p of c.policies.filter((x) => x.action === 'read' && x.condition === 'all')) {
    const role = c.roles.find((r) => r.name === p.role);
    const e = c.entities.find((x) => x.name === p.entity);
    const pii = e?.fields.filter((f) => f.pii).map((f) => f.name) ?? [];
    if (role && (role.auth === 'user' || role.auth === 'anonymous') && pii.length)
      out.push(
        finding(
          4,
          'pii-read-all',
          'failed',
          `Every ${p.role} can read all ${e!.name} rows, including ${pii.join(', ')}.`,
          e!.name,
        ),
      );
  }
  for (const o of c.operations.filter((x) => x.kind === 'command' && x.exposure === 'public')) {
    const main = c.entities.find((e) => e.name === o.entities[0]);
    if (main && main.owner.via !== 'none' && !c.auth.guestAllowed)
      out.push(
        finding(
          4,
          'public-owned-write',
          'failed',
          `${o.id} lets anyone write ${main.name} rows, which belong to their owners.`,
          o.id,
        ),
      );
  }
  return {
    findings: okIfEmpty(
      4,
      'access',
      'Every operation names its roles and every personal record has an owner.',
      out,
    ),
  };
};

/**
 * Pass 5 — mass assignment: callers never send ids, owners, prices, totals or statuses. Such
 * inputs are removed (the server sets them); unknown inputs are a judgment call.
 */
export const massAssignment: Pass = (c) => {
  const out: ValidationFinding[] = [];
  const fixed = clone(c);
  for (const o of fixed.operations) {
    const fields = o.entities.flatMap((n) => c.entities.find((e) => e.name === n)?.fields ?? []);
    const main = c.entities.find((e) => e.name === o.entities[0]);
    // Only a direct owner column (the user's id) is server-set. A link to a parent the row is
    // owned through (a review's visit) is chosen by the caller; access rules check it is theirs.
    const ownerCol =
      main?.owner.via === 'self'
        ? /\.(\w+)$/.exec(main.owner.path.split('→')[0]!.trim())?.[1]
        : undefined;
    const server = (name: string) => {
      const f = fields.find((x) => x.name === name || camel(x.column) === name);
      return name === 'id' || (f && (f.serverOnly || f.column === ownerCol));
    };
    const drop = o.input.filter(server);
    if (drop.length) {
      o.input = o.input.filter((x) => !drop.includes(x));
      out.push(
        finding(
          5,
          'server-field',
          'autofix',
          `${o.id} accepted ${drop.join(', ')} from the caller — the server sets these now.`,
          o.id,
        ),
      );
    }
    // Nested rows (an order's lines): the same rules, plus the link column the server fills.
    for (const n of o.nested) {
      const ne = c.entities.find((e) => e.name === n.entity);
      const nf = (x: string) =>
        ne?.fields.find(
          (f) => f.name === x || camel(f.column) === x || camel(f.column) === `${x}Id`,
        );
      const bad = n.input.filter((x) => {
        const f = nf(x);
        return x === 'id' || !f || f.serverOnly || (n.link === 'child' && f.column === n.column);
      });
      if (!bad.length) continue;
      n.input = n.input.filter((x) => !bad.includes(x));
      out.push(
        finding(
          5,
          'nested-input',
          'autofix',
          `${o.id} accepted ${bad.join(', ')} in "${n.key}" — removed (server-set or not a ${n.entity} column).`,
          o.id,
        ),
      );
    }
    const unknown = o.input.filter(
      (x) =>
        !fields.some((f) => f.name === x || camel(f.column) === x || camel(f.column) === `${x}Id`),
    );
    if (unknown.length)
      out.push(
        finding(
          5,
          'unknown-input',
          'judgment',
          `${o.id} takes inputs that match no column: ${unknown.join(', ')}.`,
          o.id,
        ),
      );
  }
  return {
    contract: out.some((f) => f.status === 'autofix') ? fixed : undefined,
    findings: okIfEmpty(5, 'inputs', 'Operations accept only fields a caller may set.', out),
  };
};
