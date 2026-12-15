import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { inputColumns } from '../compile/rpc-parts';
import { snake } from '../names';
import { adapterNote } from './adapter-notes';
import { listKeys } from './list-params';
import { opRoute } from './routes';

export interface AdapterEntry {
  operation: string;
  /** Frontend service file that owns the call (`src/services/booking.ts`). */
  file: string;
  /** The exported function the pages already call (same name as the mock). */
  fn: string;
  /** The real call that replaces the mock body. */
  call: string;
  /** Whose rows it returns, what `input` holds, and what it still waits for ('' when clear). */
  note: string;
}

const kebab = (s: string) => snake(s).replace(/_/g, '-');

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
  if (op.effect === 'create')
    return `supabase.from('${e.table}').insert(${payload}).select().single()`;
  if (op.effect === 'delete') return `supabase.from('${e.table}').delete().eq('id', id)`;
  return `supabase.from('${e.table}').update(${payload}).eq('id', id).select().single()`;
}

/** A list call with the filters the page passes (`query`: only the keys the list accepts). */
function getUrl(c: BackendContractContent, op: Operation, path: string): string {
  const e = c.entities.find((x) => x.name === op.entities[0]);
  const keys = e ? listKeys(c, op, e) : [];
  const note = keys.length ? ` /* query keys: ${keys.join(', ')} */` : '';
  return `\`${path}?\${new URLSearchParams({ limit: '20', ...query })}\`${note}`;
}

/** An own server replays a repeated create; a move or update is safe to repeat as it is. */
const sendsKey = (op: Operation) => op.idempotent && op.effect === 'create';

function httpCall(c: BackendContractContent, op: Operation): string {
  const r = opRoute(c, op);
  const headers = `headers: { 'Content-Type': 'application/json'${sendsKey(op) ? `, 'Idempotency-Key': idempotencyKey` : ''} }`;
  if (r.method === 'GET') return `fetch(${getUrl(c, op, r.path)}, { credentials: 'include' })`;
  const url = r.path.includes(':id') ? `\`${r.path.replace(':id', '${id}')}\`` : `'${r.path}'`;
  return `fetch(${url}, { method: 'POST', credentials: 'include', ${headers}, body: JSON.stringify(input) })`;
}

/** Laravel (Sanctum SPA): fetch the CSRF cookie first, then send it back as X-XSRF-TOKEN. */
function laravelCall(c: BackendContractContent, op: Operation): string {
  const r = opRoute(c, op);
  if (r.method === 'GET')
    return `fetch(${getUrl(c, op, r.path)}, { credentials: 'include', headers: { Accept: 'application/json' } })`;
  const url = r.path.includes(':id') ? `\`${r.path.replace(':id', '${id}')}\`` : `'${r.path}'`;
  const token = `decodeURIComponent(document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)?.[1] ?? '')`;
  const headers = `headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': ${token}${sendsKey(op) ? `, 'Idempotency-Key': idempotencyKey` : ''} }`;
  return `fetch('/sanctum/csrf-cookie', { credentials: 'include' }).then(() => fetch(${url}, { method: 'POST', credentials: 'include', ${headers}, body: JSON.stringify(input) }))`;
}

/**
 * Which real call replaces each mock service function. The function keeps its name and return
 * shape, so pages and components do not change (the frontend architecture's promise). Internal
 * operations have no adapter: the browser never calls them.
 */
export function adapterMap(c: BackendContractContent): AdapterEntry[] {
  if (c.target === 'none' || c.target === 'builtin') return [];
  return c.operations
    .filter((o) => o.exposure !== 'internal')
    .map((op) => ({
      operation: op.id,
      file: `src/services/${kebab(op.entities[0]!)}.ts`,
      fn: op.id,
      call:
        c.target === 'supabase'
          ? supabaseCall(c, op)
          : c.target === 'laravel'
            ? laravelCall(c, op)
            : httpCall(c, op),
      note: adapterNote(c, op),
    }));
}
