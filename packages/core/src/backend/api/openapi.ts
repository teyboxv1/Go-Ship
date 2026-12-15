import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { compileRpcs } from '../compile/rpc';
import { inputColumns } from '../compile/rpc-parts';
import { snake } from '../names';
import { fieldSchema } from './json-schema';
import { listPage, listParams } from './list-params';
import { opRoute } from './routes';

type C = BackendContractContent;
type Json = Record<string, unknown>;

/** Read model of a table: what the API returns (column names, as Supabase returns them). */
function readModel(e: ContractEntity): Json {
  const props: Json = Object.fromEntries(e.fields.map((f) => [f.column, fieldSchema(f)]));
  if (e.audit)
    Object.assign(props, {
      created_at: { type: 'string', format: 'date-time' },
      updated_at: { type: 'string', format: 'date-time' },
    });
  return {
    type: 'object',
    description: e.description,
    properties: props,
    required: e.fields.filter((f) => !f.nullable).map((f) => f.column),
  };
}

/** Request body: only the operation's input fields; everything else is rejected (mass assignment). */
function inputModel(e: ContractEntity, op: Operation): Json {
  const cols = inputColumns(e, op);
  return {
    type: 'object',
    additionalProperties: false,
    properties: Object.fromEntries(cols.map((c) => [c.key, fieldSchema(c.field)])),
    required: cols.filter((c) => !c.field.nullable).map((c) => c.key),
  };
}

const ERROR_CODES = /^(\d{3})/;
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

function responses(op: Operation, entity: string, list: boolean): Json {
  // V1: an own-server query is always a page of rows (the runtimes' list).
  const page = op.kind === 'query' && op.transport === 'http';
  const ok = {
    schema: page
      ? listPage(ref(entity))
      : list
        ? { type: 'array', items: ref(entity) }
        : ref(entity),
  };
  const out: Json = { '200': { description: 'OK', content: { 'application/json': ok } } };
  for (const e of op.errors) {
    const code = ERROR_CODES.exec(e)?.[1];
    if (code) out[code] = { $ref: '#/components/responses/Error' };
  }
  return out;
}

/** PostgREST method of a direct table write, from the declared effect (C1), never the name. */
const TABLE_METHOD: Record<Operation['effect'], string> = {
  read: 'get',
  create: 'post',
  update: 'patch',
  transition: 'patch',
  delete: 'delete',
};

/** Path and method per transport. Supabase: PostgREST tables and RPCs, Edge Functions; own API: REST. */
function route(c: C, op: Operation, e: ContractEntity) {
  if (op.transport === 'rpc') return { path: `/rest/v1/rpc/${snake(op.id)}`, method: 'post' };
  if (op.transport === 'edge') return { path: `/functions/v1/${snake(op.id)}`, method: 'post' };
  if (op.transport === 'table')
    return op.kind === 'query'
      ? { path: `/rest/v1/${e.table}`, method: 'get' }
      : { path: `/rest/v1/${e.table}`, method: TABLE_METHOD[op.effect] };
  // Own servers (TypeScript, Laravel): one route per operation, shared with the runtimes.
  const r = opRoute(c, op);
  return { path: r.openapi, method: r.method.toLowerCase() };
}

function parameters(op: Operation, path: string, method: string): Json[] {
  const out: Json[] = [];
  if (path.includes('{id}'))
    out.push({
      name: 'id',
      in: 'path',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    });
  if (op.transport === 'table' && method === 'patch')
    out.push({
      name: 'id',
      in: 'query',
      required: false,
      description: 'PostgREST filter, e.g. eq.<uuid>',
      schema: { type: 'string' },
    });
  if (op.pagination === 'cursor') {
    out.push({
      name: 'limit',
      in: 'query',
      schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    });
    out.push(
      op.transport === 'table'
        ? { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 } }
        : { name: 'cursor', in: 'query', schema: { type: 'string' } },
    );
  }
  if (op.idempotent && op.kind === 'command' && op.transport !== 'rpc')
    out.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    });
  return out;
}

/**
 * OpenAPI 3.1 for every operation the frontend may call. Internal operations (webhooks, jobs)
 * are left out on purpose: the browser must never call them. `x-go-ship-*` fields trace each
 * operation back to its rule or screen action.
 */
export function compileOpenApi(c: C, projectName: string, revision = 1): Json {
  const paths: Record<string, Json> = {};
  const schemas: Json = {};
  const rpcNames = new Set(compileRpcs(c).map((r) => r.operation));
  for (const e of c.entities) schemas[e.name] = readModel(e);
  for (const op of c.operations.filter((o) => o.exposure !== 'internal')) {
    const e = c.entities.find((x) => x.name === op.entities[0]);
    if (!e) continue;
    const { path, method } = route(c, op, e);
    const list = op.kind === 'query' && op.pagination === 'cursor';
    const body =
      op.kind === 'command'
        ? op.transport === 'rpc'
          ? {
              type: 'object',
              additionalProperties: false,
              required: ['payload'],
              properties: {
                payload: inputModel(e, op),
                idempotency_key: { type: ['string', 'null'] },
              },
            }
          : inputModel(e, op)
        : undefined;
    if (body) schemas[`${op.id[0]!.toUpperCase()}${op.id.slice(1)}Input`] = body;
    paths[path] = {
      ...(paths[path] ?? {}),
      [method]: {
        operationId: op.id,
        summary: op.source,
        tags: [e.name],
        security: op.exposure === 'public' ? [{ apikey: [] }] : [{ apikey: [], bearerAuth: [] }],
        parameters: [
          ...parameters(op, path, method),
          ...(op.kind === 'query' && op.transport === 'http' ? listParams(c, op, e) : []),
        ],
        ...(body
          ? {
              requestBody: {
                required: true,
                content: {
                  'application/json': {
                    schema: ref(`${op.id[0]!.toUpperCase()}${op.id.slice(1)}Input`),
                  },
                },
              },
            }
          : {}),
        responses: responses(op, e.name, list),
        'x-go-ship-source': op.source,
        'x-go-ship-rate-class': op.rateClass,
        'x-go-ship-idempotent': op.idempotent,
        ...(rpcNames.has(op.id) ? { 'x-go-ship-function': snake(op.id) } : {}),
      },
    };
  }
  schemas.Error = {
    type: 'object',
    required: ['code', 'message'],
    properties: { code: { type: 'string' }, message: { type: 'string' } },
  };
  return {
    openapi: '3.1.0',
    info: {
      title: `${projectName} API`,
      version: `${revision}.0.0`,
      description:
        'Generated by Go Ship from the Backend Contract. Internal operations (webhooks, jobs) are not listed.',
    },
    paths,
    components: {
      schemas,
      responses: {
        Error: { description: 'Error', content: { 'application/json': { schema: ref('Error') } } },
      },
      securitySchemes: {
        apikey: { type: 'apiKey', in: 'header', name: 'apikey' },
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
  };
}
