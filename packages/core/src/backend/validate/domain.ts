import type { ValidationFinding } from '@go-ship/schemas';
import { uniqueColumns } from '../resolve';
import { clone, finding, okIfEmpty, type Pass } from './finding';

/** Pass 6 — status flows are complete: known states, reachable, each move has an operation. */
export const stateMachines: Pass = (c) => {
  const out: ValidationFinding[] = [];
  const ops = new Set(c.operations.map((o) => o.id));
  for (const m of c.stateMachines) {
    const s = `${m.entity}.${m.field}`;
    if (!m.transitions.length) {
      out.push(
        finding(
          6,
          'no-transitions',
          'judgment',
          `${s} has states (${m.states.join(', ')}) but no allowed moves.`,
          m.entity,
        ),
      );
      continue;
    }
    for (const t of m.transitions) {
      if (!m.states.includes(t.from) || !m.states.includes(t.to))
        out.push(
          finding(
            6,
            'unknown-state',
            'failed',
            `${s}: move ${t.from} → ${t.to} uses a state not in ${m.states.join('|')}.`,
            m.entity,
          ),
        );
      if (!ops.has(t.operation))
        out.push(
          finding(
            6,
            'no-operation',
            'judgment',
            `${s}: move ${t.from} → ${t.to} needs operation ${t.operation}, which does not exist.`,
            m.entity,
          ),
        );
    }
    const reached = new Set([m.states[0]!]);
    for (let grew = true; grew;) {
      grew = false;
      for (const t of m.transitions)
        if (reached.has(t.from) && !reached.has(t.to)) grew = !!reached.add(t.to);
    }
    const dead = m.states.filter((x) => !reached.has(x));
    if (dead.length)
      out.push(
        finding(
          6,
          'unreachable',
          'judgment',
          `${s}: ${dead.join(', ')} can never be reached from ${m.states[0]}.`,
          m.entity,
        ),
      );
  }
  return { findings: okIfEmpty(6, 'states', 'Every status flow is complete and reachable.', out) };
};

/** Pass 7 — contested items (slots, seats, stock) are protected by a unique group or a lock. */
export const concurrency: Pass = (c) => {
  if (c.capabilities.concurrency.level !== 'high')
    return {
      findings: [
        finding(7, 'concurrency', 'ok', 'Nothing here can be taken by two people at once.'),
      ],
    };
  // Unique (resource, start) only blocks identical start times; 10:00–10:30 and 10:15 still overlap.
  const startOnly = c.entities.filter(
    (e) =>
      !e.exclusions.length &&
      e.uniques
        .map((g) => uniqueColumns(e, g))
        .some(
          (u) =>
            u.length === 2 &&
            e.fields.some((f) => f.column === u[1] && f.type === 'timestamptz') &&
            e.fields.some((f) => f.column === u[0] && f.type === 'ref'),
        ),
  );
  const overlap = startOnly.map((e) =>
    finding(
      7,
      'start-only',
      'judgment',
      `${e.name} only blocks bookings with the same start time; overlapping times (10:00–10:30 and 10:15) still both go through. Use an overlap rule (start + end) instead.`,
      e.name,
    ),
  );
  const guarded =
    c.operations.some(
      (o) => o.transaction && (o.transaction.locks.length || o.transaction.unique.length),
    ) || c.entities.some((e) => e.kind === 'core' && (e.uniques.length || e.exclusions.length));
  return {
    findings: [
      ...overlap,
      guarded
        ? finding(
            7,
            'concurrency',
            'ok',
            'Bookings or stock are guarded by a unique constraint or a row lock.',
          )
        : finding(
            7,
            'unguarded',
            'failed',
            'Slots, seats or stock can be taken twice: no unique constraint or locked transaction protects them.',
          ),
    ],
  };
};

const MONEY_NAME = /(price|amount|total|cost|fee|balance|subtotal|refund|payout)/i;

/** Pass 8 — money is integer minor units, in a known currency. */
export const money: Pass = (c) => {
  const out: ValidationFinding[] = [];
  const fixed = clone(c);
  for (const e of fixed.entities)
    for (const f of e.fields) {
      if (MONEY_NAME.test(f.name) && (f.type === 'numeric' || f.type === 'int')) {
        f.type = 'money';
        out.push(
          finding(
            8,
            'money-type',
            'autofix',
            `${e.name}.${f.name} is money — stored as integer minor units now.`,
            e.name,
          ),
        );
      }
    }
  if (c.currency === null && c.entities.some((e) => e.fields.some((f) => f.type === 'money')))
    out.push(
      finding(
        8,
        'currency',
        'judgment',
        'Which currency are prices in? Nothing in the spec says (SAR, USD, …); every amount is stored in its smallest unit.',
      ),
    );
  return {
    contract: out.some((f) => f.status === 'autofix') ? fixed : undefined,
    findings: okIfEmpty(8, 'money', 'Money is stored as integers and computed on the server.', out),
  };
};
