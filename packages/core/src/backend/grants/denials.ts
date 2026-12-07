import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { denied } from './context';
import { covers } from './coverage';
import { operationRequirements } from './requirements';

/*
 * C2-E denials. A person who answers "nobody" to a permission closes it for every operation that
 * needs it: such an operation is held (left out of the generated backend and of Go Ship's default
 * rules) unless confirmed permissions decide it. Failing closed: one denied permission covering
 * any required need holds the operation, even where another proposal would also cover it.
 */

type C = BackendContractContent;

export const DENIED_CODE = 'grant-denied';

export function deniedFindings(c: C, active: Set<string>, held: Set<string>): ValidationFinding[] {
  const denials = c.grants.filter(denied);
  if (!denials.length) return [];
  const out: ValidationFinding[] = [];
  for (const op of c.operations) {
    if (active.has(op.id) || held.has(op.id)) continue;
    const ids = new Set(
      operationRequirements(c, op)
        .filter((r) => !r.optional)
        .flatMap((r) => denials.filter((d) => covers(c, d, r)).map((d) => d.id)),
    );
    if (!ids.size) continue;
    out.push({
      pass: 4,
      code: DENIED_CODE,
      status: 'failed',
      message: `${op.id} needs ${[...ids].join(', ')}, which a person answered "nobody" to. It is held (not generated) until a person allows a permission that covers it.`,
      subject: op.id,
    });
  }
  return out;
}
