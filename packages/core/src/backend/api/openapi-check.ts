import type { BackendContractContent } from '@go-ship/schemas';

type Json = Record<string, unknown>;
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

/** Every `$ref` string anywhere in the document. */
function refs(x: unknown, out: string[] = []): string[] {
  if (Array.isArray(x)) x.forEach((v) => refs(v, out));
  else if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x)) {
      if (k === '$ref' && typeof v === 'string') out.push(v);
      else refs(v, out);
    }
  return out;
}

const resolve = (doc: Json, pointer: string) =>
  pointer
    .replace(/^#\//, '')
    .split('/')
    .reduce<unknown>(
      (node, key) => (node && typeof node === 'object' ? (node as Json)[key] : undefined),
      doc,
    );

/**
 * Structural OpenAPI 3.1 checks Go Ship relies on (no extra dependency): version and info,
 * unique operationIds, responses on every operation, every `$ref` resolves, every security
 * scheme exists, every operation traces to a rule or screen action, and no internal operation
 * is exposed. Returns the problems (empty = valid).
 */
export function checkOpenApi(doc: Json, contract: BackendContractContent): string[] {
  const problems: string[] = [];
  if (doc.openapi !== '3.1.0') problems.push('openapi must be 3.1.0');
  const info = doc.info as Json | undefined;
  if (!info?.title || !info?.version) problems.push('info.title and info.version are required');
  const schemes = Object.keys(((doc.components as Json)?.securitySchemes as Json) ?? {});
  const internal = new Set(
    contract.operations.filter((o) => o.exposure === 'internal').map((o) => o.id),
  );
  const seen = new Set<string>();
  for (const [path, item] of Object.entries((doc.paths as Json) ?? {})) {
    if (!path.startsWith('/')) problems.push(`path ${path} must start with /`);
    for (const m of METHODS) {
      const op = (item as Json)[m] as Json | undefined;
      if (!op) continue;
      const id = String(op.operationId ?? '');
      if (!id) problems.push(`${m.toUpperCase()} ${path} has no operationId`);
      if (seen.has(id)) problems.push(`operationId ${id} is used twice`);
      seen.add(id);
      if (internal.has(id)) problems.push(`internal operation ${id} is exposed`);
      if (!op['x-go-ship-source']) problems.push(`${id} does not trace to a rule or screen action`);
      if (!op.responses || !Object.keys(op.responses as Json).length)
        problems.push(`${id} has no responses`);
      for (const req of (op.security as Json[] | undefined) ?? [])
        for (const name of Object.keys(req))
          if (!schemes.includes(name)) problems.push(`${id} uses unknown security scheme ${name}`);
    }
  }
  for (const r of new Set(refs(doc)))
    if (!r.startsWith('#/') || resolve(doc, r) === undefined)
      problems.push(`$ref ${r} does not resolve`);
  return problems;
}
