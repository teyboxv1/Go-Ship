import { invariantPlan } from './plan';
import { fillOf } from './withheld';

/*
 * C3-D3 (plan §2.4): the required columns a SHIPPED derived trigger fills when a row is written
 * through a trusted path (a Go Ship function, the own-server runtime). The generated writes leave
 * these columns to the trigger instead of a "set it on the server" TODO, so nothing invites a
 * coding tool to compute the value from the request. A withheld trigger fills nothing.
 */

type Shape = Parameters<typeof invariantPlan>[0];

/** `Entity.column` → the trigger that fills it, with its rule ids. */
export function triggerFills(c: Shape): Map<string, { name: string; ids: string[] }> {
  const out = new Map<string, { name: string; ids: string[] }>();
  for (const a of invariantPlan(c).artifacts)
    for (const key of fillOf(a)) out.set(key, { name: a.name, ids: a.ids });
  return out;
}

/** The SQL a generated insert writes for a trigger-filled column (the trigger overwrites it). */
export const filledExpr = (t: { name: string; ids: string[] }) =>
  `null /* filled by the ${t.name} trigger (${t.ids.join(', ')}) */`;
