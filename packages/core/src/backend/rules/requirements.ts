import type {
  BackendContractContent,
  ColumnCheck,
  ContractEntity,
  Operation,
  SpecRequirement,
  SpecRule,
} from '@go-ship/schemas';
import { isCritical } from '../typing/critical';
import { locationOps } from './critical';

/*
 * Every confirmed spec rule reaches the operations it is about. The AI draft turns a spec rule
 * into one typed rule ("the deposit is copied from the tool"), but its edge cases ("a range over
 * 14 days is refused", "not your own tool") are requirements too. They are matched here by the
 * rule ids each operation names as its source: nothing is guessed about what is enforced, so what
 * Go Ship does not know to be enforced stays on the operation's list.
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'operations' | 'stateMachines' | 'invariants' | 'target' | 'policies'
>;

/** An edge case the server can refuse, whatever words the screen shows. */
const REFUSAL =
  /\b(can(?:'|’)?t|cannot|can not|must|only|never|not allowed|not available|not a valid|invalid|refuse[sd]?|reject(?:s|ed)?|block(?:s|ed)?|already|before|after|over|under|above|below|longer|shorter|more than|less than|fewer than|at most|at least|up to|maximum|minimum|past|negative|decimal|empty|own|required|overlap(?:s|ping)?|inclusive|hides?|excludes?|no \w+ form|does not|do not)\b/i;
/** Who sees what, or how a screen looks: the permissions or the app's screens keep it. */
const DISPLAY =
  /^(only .+ (sees?|views?)\b)|\b(does not|doesn't|do not) see\b|\b(button|icon|empty-state|toast|dialog|calendar|badge)\b/i;

export const serverCheck = (line: string) => REFUSAL.test(line) && !DISPLAY.test(line);

const names = (source: string, id: string) =>
  new RegExp(`(^|[^A-Za-z0-9])${id.replace(/[^\w-]/g, '')}([^A-Za-z0-9]|$)`).test(source);

const numbers = (s: string) => [...new Set((s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number))];

/** The limits a generated database check keeps, as a person would write them (money in units). */
function limits(e: ContractEntity, x: ColumnCheck): number[] {
  const money = e.fields.some((f) => f.column === x.column && f.type === 'money');
  const of = (n?: number) => (n === undefined ? [] : [money ? n / 100 : n]);
  return x.kind === 'range' || x.kind === 'length' ? [...of(x.min), ...of(x.max)] : [];
}

/** A plain limit ("2–60 characters") that one generated check on the table already keeps in full. */
const checked = (e: ContractEntity, line: string) => {
  const said = numbers(line);
  if (!said.length || /decimal|whole|empty/i.test(line)) return false;
  return e.checks.some((x) => {
    const kept = limits(e, x);
    return said.every((n) => kept.includes(n));
  });
};

/** Can the request itself break the line? (State and role lines of a move are checked by the move.) */
function breakable(c: C, op: Operation, line: string): boolean {
  if (op.kind !== 'command' || op.exposure === 'internal') return false;
  if (!op.input.length && !op.nested.length) return false;
  const e = c.entities.find((x) => x.name === op.entities[0]);
  if (e && checked(e, line)) return false;
  return op.effect !== 'transition' || numbers(line).length > 0;
}

/** The spec rules tied to this contract's operations. */
export function specRequirements(c: C, rules: SpecRule[]): SpecRequirement[] {
  return rules.flatMap((r) => {
    // The rule ids an operation names as its source, or a typed rule of it located there.
    const placed = c.invariants.filter((v) => v.source === r.id).flatMap((v) => locationOps(c, v));
    const ops = c.operations.filter(
      (o) => o.transport === 'http' && (names(o.source, r.id) || placed.includes(o)),
    );
    const statement = `Given ${r.given}, when ${r.when}: ${r.then}`;
    // The outcome itself may be a refusal ("the request is blocked when the dates overlap").
    const checks = [
      ...(serverCheck(r.then) ? [statement] : []),
      ...r.edgeCases.filter(serverCheck),
    ];
    // One no operation claims is kept too: the phase says Go Ship could not place it.
    if (!ops.length && !checks.length) return [];
    const typed = c.invariants.filter((v) => v.source === r.id);
    const critical = typed.some((v) => isCritical(c, v));
    // The statement itself is the typed rule's job: enforced, or blocking on its own (agent.ts).
    const own = checks.filter((x) => x !== statement);
    return [
      {
        id: r.id,
        statement,
        checks,
        operations: ops.map((o) => o.id),
        required: critical
          ? ops.filter((o) => own.some((x) => breakable(c, o, x))).map((o) => o.id)
          : [],
      },
    ];
  });
}

type WithRequirements = Pick<BackendContractContent, 'operations'> &
  Partial<Pick<BackendContractContent, 'requirements'>>;

/** The requirements of one operation that carry something to check on the server. */
export const requirementsOf = (c: WithRequirements, op: { id: string }): SpecRequirement[] =>
  (c.requirements ?? []).filter((r) => r.operations.includes(op.id) && r.checks.length > 0);

/** The requirement ids `op` must not run without. */
export const requiredRequirements = (c: WithRequirements, op: { id: string }): string[] =>
  (c.requirements ?? []).filter((r) => r.required.includes(op.id)).map((r) => r.id);

/** One requirement as a rule line (`R3 (spec): …`), on one line. */
export const requirementLine = (r: SpecRequirement): string =>
  `${r.id} (spec): check on the server: ${r.checks.map((x) => x.replace(/\s+/g, ' ').trim()).join('; ')}.`;
