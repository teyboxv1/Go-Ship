import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { inputColumns } from '../compile/rpc-parts';
import { servedOperations } from '../stacks/operation-scope';
import { relatedNames } from '../stacks/related-names';
import { requiredRules, stubbable } from '../rules/agent';
import { requiredRequirements } from '../rules/requirements';
import { ownServer } from './openapi-server';

/*
 * What a frontend call must know that its URL does not say: whose rows come back, what `input`
 * holds and in which unit, and whether the action waits for a rule the app still has to build.
 */

type C = BackendContractContent;

/** Whose rows a list returns. */
function scopeNote(c: C, op: Operation): string[] {
  if (op.kind !== 'query') return [];
  if (op.ownRows)
    return ownServer(c)
      ? ["returns only the signed-in person's own rows (the server decides; send no owner filter)"]
      : [`must return only the signed-in person's own rows: ${supabaseMine(op)}`];
  const limited = c.policies.filter((p) => servedOperations(c, p)?.includes(op.id));
  const fields = [...new Set(limited.flatMap((p) => p.fields ?? []))];
  return fields.length
    ? [`other people's rows come back with ${fields.join(', ')} only (no names, no messages)`]
    : [];
}

/** Supabase reads tables directly: its row rules cannot know which list asked, so the call filters. */
function supabaseMine(op: Operation): string {
  const cols = op.ownRows?.columns ?? [];
  if (!cols.length) return 'filter by the signed-in user';
  return cols.length === 1
    ? `add \`.eq('${cols[0]}', user.id)\``
    : `add \`.or('${cols.map((x) => `${x}.eq.' + user.id`).join(" + ',")})\``;
}

/** The linked names a row carries, so the page never loads a whole table to find them. */
function relatedNote(c: C, op: Operation): string[] {
  const keys = ownServer(c) ? relatedNames(c, op).map((r) => r.key) : [];
  return keys.length
    ? [
        `rows also carry ${keys.join(', ')} (left out when the person may not see it: never load the linked table to find it)`,
      ]
    : [];
}

function inputNote(c: C, op: Operation, e: ContractEntity): string[] {
  if (op.kind !== 'command' || !ownServer(c)) return [];
  const cols = inputColumns(e, op);
  const keys = [
    ...cols.map((x) => `${x.key}${x.field.nullable || op.effect === 'transition' ? '?' : ''}`),
    ...op.nested.map((n) => n.key),
  ];
  const money = cols.filter((x) => x.field.type === 'money').map((x) => x.key);
  return [
    keys.length ? `\`input\` is { ${keys.join(', ')} } and nothing else` : '`input` is {}',
    ...(money.length
      ? [
          `${money.join(', ')} in minor units${c.currency ? ` of ${c.currency}` : ''} (40.00 is 4000)`,
        ]
      : []),
  ];
}

function ruleNote(c: C, op: Operation): string[] {
  if (!stubbable(c)) return [];
  const ids = [...requiredRules(c, op).map((v) => v.id), ...requiredRequirements(c, op)];
  return ids.length
    ? [`answers 501 until its rules are built (${ids.join(', ')}): show "not available yet"`]
    : [];
}

/** The note of one call, or '' when its line already says everything. */
export function adapterNote(c: C, op: Operation): string {
  const e = c.entities.find((x) => x.name === op.entities[0]);
  if (!e) return '';
  return [
    ...scopeNote(c, op),
    ...relatedNote(c, op),
    ...inputNote(c, op, e),
    ...ruleNote(c, op),
  ].join('; ');
}
