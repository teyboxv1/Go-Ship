import type { BackendCheckItem } from '@go-ship/schemas';
import { adapterMap } from '../api/adapter-map';
import { compileRpcs } from '../compile/rpc';
import { snake } from '../names';
import type { ProbeInput } from './probes';

const item = (
  x: Omit<BackendCheckItem, 'paths' | 'fix'> & { paths?: string[]; fix?: string },
): BackendCheckItem => ({ paths: [], fix: '', ...x });

/** Flows phase: an Edge Function per internal operation; webhooks look verified. */
export function flowProbes(i: ProbeInput): BackendCheckItem[] {
  const internal = i.contract.operations.filter((o) => o.exposure === 'internal');
  const fnFiles = i.snapshot.files.filter((f) => /(^|\/)supabase\/functions\//.test(f.path));
  const missing = internal.filter(
    (o) =>
      !fnFiles.some(
        (f) =>
          f.path.includes(`supabase/functions/${snake(o.id)}/`) ||
          f.path.includes(`supabase/functions/${snake(o.id).replace(/_/g, '-')}/`),
      ),
  );
  const out = [
    item({
      id: 'edge-functions',
      title: 'Server-only operations are Edge Functions',
      phase: 'flows',
      status: !internal.length ? 'not_applicable' : missing.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: !internal.length
        ? 'No server-only operations.'
        : missing.length
          ? `Missing: ${missing.map((o) => `supabase/functions/${snake(o.id)}/`).join(', ')}.`
          : 'Every server-only operation has a function.',
      fix: missing.length
        ? `Create these Supabase Edge Functions: ${missing.map((o) => snake(o.id)).join(', ')}.`
        : '',
    }),
  ];
  if (i.contract.integrations.some((x) => x.webhook)) {
    const verified = fnFiles.some((f) =>
      /signature|constructEvent|verifyWebhook|hmac/i.test(f.content),
    );
    out.push(
      item({
        id: 'webhook-signature',
        title: 'Payment webhook checks the signature',
        phase: 'flows',
        // A static scan cannot prove the check is correct: at best a warning-free "looks done".
        status: verified ? 'passed' : 'warning',
        evidence: 'static',
        detail: verified
          ? 'A function verifies a signature.'
          : 'No signature check found in supabase/functions.',
        fix: verified
          ? ''
          : 'Verify the payment provider signature and the event time before acting on a webhook; record each event id once.',
      }),
    );
  }
  return out;
}

/** Hardening phase: things only a person can try are `not_verified` with the exact step. */
export function hardeningProbes(): BackendCheckItem[] {
  return [
    item({
      id: 'rate-limits',
      title: 'Rate limits answer 429',
      phase: 'hardening',
      status: 'not_verified',
      evidence: 'manual',
      detail: 'A code scan cannot prove rate limits.',
      fix: 'Try signing in with a wrong password 20 times quickly; it must be refused with 429. Tell Go Ship the result.',
    }),
  ];
}

/** Connect phase: services call the real backend with the adapter-map calls, with idempotency keys. */
export function connectProbes(i: ProbeInput): BackendCheckItem[] {
  const services = i.snapshot.files.filter((f) => /(^|\/)src\/services\//.test(f.path));
  const missing = adapterMap(i.contract).filter((a) => {
    const f = services.find((s) => s.path.endsWith(a.file.replace(/^src\//, '')));
    const name = /'([^']+)'/.exec(a.call)?.[1] ?? a.fn;
    return !f || !f.content.includes(name);
  });
  const idem = compileRpcs(i.contract).some(
    (r) => i.contract.operations.find((o) => o.id === r.operation)?.idempotent,
  );
  const sendsKey = services.some((f) => /idempotency_key|Idempotency-Key/.test(f.content));
  const mocks = i.snapshot.files.filter(
    (f) =>
      /(^|\/)src\/(app|pages|features|components)\//.test(f.path) &&
      /from\s+['"][^'"]*(mock|fixtures?)[^'"]*['"]/i.test(f.content),
  );
  return [
    item({
      id: 'adapters-real',
      title: 'Services call the real backend',
      phase: 'connect',
      status: missing.length ? 'failed' : 'passed',
      evidence: 'static',
      detail: missing.length
        ? `Still mocked or missing: ${missing.map((m) => `${m.file} → ${m.fn}`).join('; ')}.`
        : 'Every service function calls the backend.',
      fix: missing.length
        ? `Replace these mock functions with the real calls: ${missing.map((m) => `${m.fn} → ${m.call}`).join('; ')}.`
        : '',
    }),
    item({
      id: 'idempotency-keys',
      title: 'Booking/order calls send an idempotency key',
      phase: 'connect',
      status: !idem ? 'not_applicable' : sendsKey ? 'passed' : 'failed',
      evidence: 'static',
      detail: !idem
        ? 'No idempotent operations.'
        : sendsKey
          ? 'Services pass an idempotency key.'
          : 'No service passes idempotency_key.',
      fix:
        idem && !sendsKey
          ? 'Create a UUID per booking/order/payment request, pass it as idempotency_key and reuse it on retry.'
          : '',
    }),
    item({
      id: 'no-mock-imports',
      title: 'Pages no longer import mock data',
      phase: 'connect',
      status: mocks.length ? 'warning' : 'passed',
      evidence: 'static',
      detail: mocks.length
        ? 'Some pages or components still import mock data.'
        : 'No mock imports in pages or components.',
      paths: mocks.map((f) => f.path),
      fix: mocks.length
        ? 'Load this data through src/services instead of importing mock files, then delete the mock files.'
        : '',
    }),
  ];
}
