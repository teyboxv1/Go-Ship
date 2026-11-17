import type { ValidationFinding } from '@go-ship/schemas';
import { CHECKOUT_OP, clone, finding, okIfEmpty, type Pass } from './finding';

/** Pass 1 — every name points at something that exists. */
export const refsResolve: Pass = (c) => {
  const out: ValidationFinding[] = [];
  const entities = new Set(c.entities.map((e) => e.name));
  const ops = new Set(c.operations.map((o) => o.id));
  for (const e of c.entities)
    for (const f of e.fields.filter((x) => x.type === 'ref'))
      if (!f.ref || !entities.has(f.ref))
        out.push(
          finding(
            1,
            'ref-missing',
            'failed',
            `${e.name}.${f.name} links to unknown table "${f.ref}".`,
            e.name,
          ),
        );
  for (const p of c.policies)
    if (!entities.has(p.entity))
      out.push(
        finding(1, 'policy-entity', 'failed', `Policy on unknown table "${p.entity}".`, p.entity),
      );
  for (const m of c.stateMachines) {
    const e = c.entities.find((x) => x.name === m.entity);
    if (!e?.fields.some((f) => f.column === m.field))
      out.push(
        finding(
          1,
          'state-field',
          'failed',
          `State machine field ${m.entity}.${m.field} does not exist.`,
          m.entity,
        ),
      );
  }
  for (const q of c.queryPatterns) {
    const e = c.entities.find((x) => x.name === q.entity);
    const missing = [...q.filter, ...q.sort].filter(
      (col) => col !== 'created_at' && !e?.fields.some((f) => f.column === col),
    );
    if (missing.length)
      out.push(
        finding(
          1,
          'query-column',
          'judgment',
          `Query ${q.id} on ${q.entity} uses unknown columns: ${missing.join(', ')}.`,
          q.entity,
        ),
      );
  }
  for (const v of c.invariants)
    if (
      v.location &&
      !/\(/.test(v.location) &&
      // One operation or table, or a comma list of tables ("Customer, Order").
      !v.location.split(',').every((x) => ops.has(x.trim()) || entities.has(x.trim()))
    )
      out.push(
        finding(
          1,
          'invariant-location',
          'judgment',
          `${v.id} is enforced in "${v.location}", which is not an operation or table.`,
          v.id,
        ),
      );
  return {
    findings: okIfEmpty(
      1,
      'refs',
      'Every link, policy, state field and query points at an existing table or column.',
      out,
    ),
  };
};

/** Pass 2 — every rule has an invariant, every operation says what it serves. */
export const traceable: Pass = (c) => {
  const out: ValidationFinding[] = [];
  for (const v of c.invariants.filter((x) => x.needsReview))
    out.push(
      finding(
        2,
        'invariant-review',
        'judgment',
        `Rule ${v.source} had no drafted enforcement; Go Ship planned it as server logic — confirm or change it.`,
        v.id,
      ),
    );
  for (const o of c.operations.filter((x) => !x.source))
    out.push(
      finding(
        2,
        'op-source',
        'judgment',
        `Operation ${o.id} does not say which rule or screen action it serves.`,
        o.id,
      ),
    );
  return {
    findings: okIfEmpty(
      2,
      'trace',
      'Every rule is traced to an invariant and every operation to its source.',
      out,
    ),
  };
};

/** Pass 3 — the chosen backend can enforce each invariant. */
export const enforceable: Pass = (c) => {
  const out: ValidationFinding[] = [];
  if (c.target === 'builtin')
    for (const v of c.invariants.filter(
      (x) => x.enforcement === 'constraint' || x.enforcement === 'transaction',
    ))
      out.push(
        finding(
          3,
          'not-enforceable',
          'judgment',
          `${v.id} needs a database ${v.enforcement}, which the built-in database cannot guarantee.`,
          v.id,
        ),
      );
  if (c.target === 'none' && c.invariants.length)
    out.push(
      finding(
        3,
        'no-backend',
        'judgment',
        `There are ${c.invariants.length} rules but no backend; they will only be checked in the browser.`,
      ),
    );
  return {
    findings: okIfEmpty(3, 'enforce', `The ${c.target} backend can enforce every invariant.`, out),
  };
};

/**
 * Pass 12 — the user's guest-checkout answer wins. A public checkout without guest checkout
 * is a security hole: fixed to `authenticated`. Guest checkout with a signed-in-only checkout
 * is a judgment call (the AI may have had a reason).
 */
export const guestConflicts: Pass = (c) => {
  const out: ValidationFinding[] = [];
  const fixed = clone(c);
  for (const o of fixed.operations.filter((x) => x.kind === 'command' && CHECKOUT_OP.test(x.id))) {
    if (!c.auth.guestAllowed && o.exposure === 'public') {
      o.exposure = 'authenticated';
      out.push(
        finding(
          12,
          'guest-closed',
          'autofix',
          `${o.id} was public, but guests may not check out — now signed-in only.`,
          o.id,
        ),
      );
    } else if (c.auth.guestAllowed && o.exposure !== 'public') {
      out.push(
        finding(
          12,
          'guest-open',
          'judgment',
          `Guests may check out, but ${o.id} requires sign-in.`,
          o.id,
        ),
      );
    }
  }
  return {
    contract: out.some((f) => f.status === 'autofix') ? fixed : undefined,
    findings: okIfEmpty(12, 'guest', 'Checkout access matches the guest-checkout decision.', out),
  };
};
