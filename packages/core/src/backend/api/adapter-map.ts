import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { inputColumns } from '../compile/rpc-parts';
import { snake } from '../names';

export interface AdapterEntry {
  operation: string;
  /** Frontend service file that owns the call (`src/services/booking.ts`). */
  file: string;
  /** The exported function the pages already call (same name as the mock). */
  fn: string;
  /** The real call that replaces the mock body. */
  call: string;
}

const kebab = (s: string) => snake(s).replace(/_/g, '-');
const CREATE = /^(create|add|place|book|make|submit|register|start|request|reserve)/i;

function supabaseCall(c: BackendContractContent, op: Operation): string {
  const e = c.entities.find((x) => x.name === op.entities[0])!;
  const keys = inputColumns(e, op).map((i) => i.key);
  const payload = keys.length ? `{ ${keys.join(', ')} }` : '{ id }';
  if (op.transport === 'rpc')
    return `supabase.rpc('${snake(op.id)}', { payload: ${payload}${op.idempotent ? ', idempotency_key: idempotencyKey' : ''} })`;
  if (op.transport === 'edge')
    return `supabase.functions.invoke('${snake(op.id)}', { body: ${payload} })`;
  if (op.kind === 'query')
    return `supabase.from('${e.table}').select('*')${op.pagination === 'cursor' ? '.range(from, from + pageSize - 1)' : ''}`;
  return CREATE.test(op.id)
    ? `supabase.from('${e.table}').insert(${payload}).select().single()`
    : `supabase.from('${e.table}').update(${payload}).eq('id', id).select().single()`;
}

function httpCall(c: BackendContractContent, op: Operation): string {
  const e = c.entities.find((x) => x.name === op.entities[0])!;
  const base = `/api/v1/${e.table.replace(/_/g, '-')}`;
  if (op.kind === 'query') return `fetch('${base}?limit=20')`;
  const key = op.idempotent ? `, headers: { 'Idempotency-Key': idempotencyKey }` : '';
  return CREATE.test(op.id)
    ? `fetch('${base}', { method: 'POST', body: JSON.stringify(input)${key} })`
    : `fetch(\`${base}/\${id}/${snake(op.id)}\`, { method: 'POST', body: JSON.stringify(input)${key} })`;
}

/**
 * Which real call replaces each mock service function. The function keeps its name and return
 * shape, so pages and components do not change (the frontend architecture's promise). Internal
 * operations have no adapter: the browser never calls them.
 */
export function adapterMap(c: BackendContractContent): AdapterEntry[] {
  if (c.target !== 'supabase' && c.target !== 'own-api') return [];
  return c.operations
    .filter((o) => o.exposure !== 'internal')
    .map((op) => ({
      operation: op.id,
      file: `src/services/${kebab(op.entities[0]!)}.ts`,
      fn: op.id,
      call: c.target === 'supabase' ? supabaseCall(c, op) : httpCall(c, op),
    }));
}
