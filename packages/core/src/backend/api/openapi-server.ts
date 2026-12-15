import type {
  BackendContractContent,
  ContractEntity,
  ContractField,
  Operation,
} from '@go-ship/schemas';
import { runtimeContract } from '../stacks/typescript/runtime-contract';
import { inputColumns } from '../compile/rpc-parts';
import { relatedNames } from '../stacks/related-names';
import { fieldSchema } from './json-schema';

/*
 * The parts of the OpenAPI document that differ on an own server (TypeScript, Laravel): how people
 * sign in, what each request takes and every status the generated runtime can answer. Read from
 * the same runtime contract the server runs, so the document and the server cannot drift apart.
 */

type C = BackendContractContent;
type Json = Record<string, unknown>;
type RcOp = ReturnType<typeof runtimeContract>['operations'][number];

export const ownServer = (c: Pick<C, 'target'>) =>
  c.target === 'typescript' || c.target === 'laravel';

const COOKIE = { typescript: 'better-auth.session_token', laravel: 'laravel_session' } as const;

export function serverSecurity(c: C): Json {
  const name = COOKIE[c.target as keyof typeof COOKIE];
  return {
    session: {
      type: 'apiKey',
      in: 'cookie',
      name,
      description:
        c.target === 'laravel'
          ? 'The session cookie set by `/api/auth/login` and `/api/auth/register` (its name follows `SESSION_COOKIE`). Send cookies with every call (`credentials: "include"`); writes also need the `X-XSRF-TOKEN` header.'
          : `The session cookie set by \`/api/auth/sign-in/email\` and \`/api/auth/sign-up/email\` (named \`__Secure-${name}\` over HTTPS). Send cookies with every call (\`credentials: "include"\`). There is no API key and no bearer token.`,
    },
  };
}

/** "minor units" with the app's currency, and an example a person can check. */
const money = (c: C) =>
  `Whole number of minor units${c.currency ? ` of ${c.currency}` : ''}, not a decimal amount: 40.00 is 4000.`;

/** A column as the server takes or returns it, with the limits it checks. */
export function serverField(c: C, e: ContractEntity, f: ContractField): Json {
  const s: Json = { ...fieldSchema(f) };
  if (f.type === 'money') s.description = money(c);
  if (f.type === 'text') delete s.maxLength;
  for (const x of e.checks.filter((k) => k.column === f.column)) {
    if (x.kind === 'length' && x.max !== undefined) s.maxLength = x.max;
    if (x.kind === 'length' && x.min !== undefined) s.minLength = x.min;
    if (x.kind === 'range' && x.min !== undefined) s.minimum = x.min;
    if (x.kind === 'range' && x.max !== undefined) s.maximum = x.max;
    if (x.kind === 'in' && x.values?.length) s.enum = x.values;
  }
  return f.nullable && typeof s.type === 'string'
    ? { ...s, type: [s.type, 'null'], ...(s.enum ? { enum: [...(s.enum as string[]), null] } : {}) }
    : s;
}

/** A row as the server returns it: a column the reader may not see is left out, never null. */
export const serverRow = (c: C, e: ContractEntity): Json => ({
  type: 'object',
  description: `${e.description} Fields the reader may not see are left out.`.trim(),
  properties: {
    ...Object.fromEntries(
      e.fields.map((f) => [
        f.column,
        // Exact decimals travel as text, so no digit is lost.
        f.type === 'numeric' ? { type: ['string', 'null'] } : serverField(c, e, f),
      ]),
    ),
    ...(e.audit
      ? {
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
        }
      : {}),
  },
  required: ['id'],
});

/** A list's row: the table's row plus the names of linked rows the list shows. */
export function serverItem(c: C, op: Operation, row: Json): Json {
  const related = relatedNames(c, op);
  if (!related.length) return row;
  const named = related.map((r) => [
    r.key,
    {
      type: ['string', 'null'],
      description: `The ${r.field} of the ${r.entity} in \`${r.column}\`. Left out when the reader may not see it.`,
    },
  ]);
  return { allOf: [row, { type: 'object', properties: Object.fromEntries(named) }] };
}

const inputs = (c: C, e: ContractEntity, op: Operation) => {
  const cols = inputColumns(e, op);
  return {
    type: 'object',
    additionalProperties: false,
    properties: Object.fromEntries(cols.map((x) => [x.key, serverField(c, e, x.field)])),
    required: cols.filter((x) => !x.field.nullable).map((x) => x.key),
  };
};

/** The request body of a write: its inputs, its lines, and the target a move asks for. */
export function serverBody(c: C, e: ContractEntity, op: Operation, rc: RcOp): Json {
  const body = inputs(c, e, op);
  const properties: Json = { ...body.properties };
  const required = [...body.required];
  for (const n of op.nested) {
    const ne = c.entities.find((x) => x.name === n.entity);
    if (!ne) continue;
    const item = inputs(c, ne, { ...op, input: n.input });
    properties[n.key] =
      n.link === 'child' ? { type: 'array', minItems: 1, maxItems: 100, items: item } : item;
    required.push(n.key);
  }
  if (rc.kind !== 'transition') return { ...body, properties, required };
  // A move's own inputs are optional; `to` is needed only when there are several targets.
  const targets = [...new Set(rc.transitions.map((t) => t.to))];
  if (targets.length > 1) properties.to = { type: 'string', enum: targets };
  return { type: 'object', properties, required: targets.length > 1 ? ['to'] : [] };
}

const WHY: Record<string, string> = {
  '400': 'A filter has the wrong format.',
  '401': 'Sign in first.',
  '403': 'Signed in, but this account may not do it (a missing role, or a row it may not add to).',
  '404': 'Not found, or not yours.',
  '409': 'Not possible now: already taken, already exists, or the status changed.',
  '419': 'The CSRF token is missing or old: get a new one from `/sanctum/csrf-cookie`.',
  '422': 'A field is missing, not allowed, or outside its limits.',
  '429': 'Too many requests: wait for the `Retry-After` seconds.',
  '500': 'Something went wrong on the server.',
  '501': 'Not available yet: the rules this action requires are not built (see its rule file).',
  '503': 'The database is at another revision than this server.',
};

/** Every status the runtime answers for this operation. */
export function serverResponses(c: C, op: Operation, rc: RcOp, ok: Json): Json {
  const write = rc.kind !== 'list';
  const codes = [
    ...(write ? [] : c.target === 'typescript' ? ['400'] : []),
    ...(op.exposure === 'public' ? [] : ['401', '403']),
    ...(write && op.exposure === 'public' ? ['403'] : []),
    ...(write ? ['404', '409', '422'] : []),
    ...(write && c.target === 'laravel' ? ['419'] : []),
    '429',
    '500',
    ...('requires' in rc && rc.requires ? ['501'] : []),
    '503',
  ];
  return {
    [rc.kind === 'create' ? '201' : '200']: {
      description: rc.kind === 'create' ? 'Created' : 'OK',
      content: { 'application/json': ok },
    },
    ...Object.fromEntries(
      codes.sort().map((s) => [
        s,
        {
          description: WHY[s],
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
      ]),
    ),
  };
}
