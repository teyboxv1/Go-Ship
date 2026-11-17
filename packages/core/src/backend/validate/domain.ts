import type { ValidationFinding } from '@go-ship/schemas';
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
  const guarded =
    c.operations.some(
      (o) => o.transaction && (o.transaction.locks.length || o.transaction.unique.length),
    ) || c.entities.some((e) => e.kind === 'core' && e.uniques.length);
  return {
    findings: [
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

/** Pass 8 — money is integer minor units, and order/booking lines snapshot the price they sold at. */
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
      if (f.type === 'money' && !f.snapshotOf) {
        const source = e.fields
          .filter((r) => r.type === 'ref')
          .map((r) => fixed.entities.find((x) => x.name === r.ref))
          .find((p) => p?.fields.some((pf) => pf.type === 'money' && /price/i.test(pf.name)));
        if (source && /price/i.test(f.name)) {
          f.snapshotOf = `${source.name}.${source.fields.find((pf) => pf.type === 'money' && /price/i.test(pf.name))!.name}`;
          out.push(
            finding(
              8,
              'snapshot',
              'autofix',
              `${e.name}.${f.name} keeps the price at the time of sale (copy of ${f.snapshotOf}).`,
              e.name,
            ),
          );
        }
      }
    }
  return {
    contract: out.length ? fixed : undefined,
    findings: okIfEmpty(8, 'money', 'Money is stored as integers and computed on the server.', out),
  };
};
