import type {
  CapabilityProfile,
  ContractEntity,
  ContractTarget,
  Environment,
  Integration,
  Job,
  Retention,
  Storage,
} from '@go-ship/schemas';

const has = (caps: CapabilityProfile, key: keyof CapabilityProfile, word: RegExp) =>
  caps[key].evidence.some((e) => word.test(e));

/** External services the app talks to, with what happens when each one fails. */
export function deriveIntegrations(caps: CapabilityProfile): Integration[] {
  const out: Integration[] = [];
  if (caps.money.level === 'high')
    out.push({
      name: 'Payments',
      purpose: 'Charge and refund; the server computes the amount, never the browser',
      failure: 'fail',
      webhook: { signed: true, replayWindowSeconds: 300 },
    });
  if (caps.jobs.level !== 'none' || has(caps, 'integrations', /email|notification/))
    out.push({
      name: 'Email / notifications',
      purpose: 'Confirmations and reminders',
      failure: 'queue',
    });
  if (has(caps, 'integrations', /maps/))
    out.push({ name: 'Maps', purpose: 'Locations and directions', failure: 'fail' });
  return out;
}

export function deriveStorage(caps: CapabilityProfile): Storage[] {
  if (caps.files.level === 'none') return [];
  const priv = caps.files.level === 'high';
  return [
    {
      bucket: priv ? 'private-uploads' : 'uploads',
      visibility: priv ? 'private' : 'public',
      maxBytes: 5 * 1024 * 1024,
      mime: priv
        ? ['image/jpeg', 'image/png', 'application/pdf']
        : ['image/jpeg', 'image/png', 'image/webp'],
      ownerPolicy: 'own',
    },
  ];
}

export function deriveJobs(integrations: Integration[]): Job[] {
  const out: Job[] = [];
  if (integrations.some((i) => i.failure === 'queue'))
    out.push({
      name: 'send-notification',
      trigger: 'after a command commits',
      idempotencyKey: 'event id',
      retries: 5,
      deadLetter: true,
    });
  if (integrations.some((i) => i.webhook))
    out.push({
      name: 'process-payment-event',
      trigger: 'payment provider webhook',
      idempotencyKey: 'provider event id',
      retries: 5,
      deadLetter: true,
    });
  return out;
}

/** Tables holding personal data get a retention rule; account deletion anonymizes them. */
export function deriveRetention(entities: ContractEntity[], caps: CapabilityProfile): Retention[] {
  if (caps.personalData.level === 'none') return [];
  return entities
    .filter((e) => e.fields.some((f) => f.pii))
    .map((e) => ({
      entity: e.name,
      keep: 'while the account is active, then as long as tax or booking law requires',
      deletion: 'anonymize' as const,
    }));
}

/** The variables each own server really reads (the same names as its README and `.env.example`). */
export const SERVER_ENV = {
  typescript: [
    'DATABASE_URL',
    'BETTER_AUTH_SECRET',
    'APP_URL',
    'TRUSTED_ORIGINS',
    'TRUSTED_PROXY_HOPS',
    'INTERNAL_SECRET',
  ],
  laravel: [
    'APP_KEY',
    'DB_CONNECTION',
    'DB_HOST',
    'DB_PORT',
    'DB_DATABASE',
    'DB_USERNAME',
    'DB_PASSWORD',
    'FRONTEND_URL',
    'SANCTUM_STATEFUL_DOMAINS',
    'SESSION_DOMAIN',
    'INTERNAL_SECRET',
  ],
};

/** Variables an app adds on top of the ones its server always reads (a payment key). */
export const appEnv = (vars: { name: string }[]): string[] =>
  vars
    .map((v) => v.name)
    .filter(
      (n) =>
        !/SUPABASE|AUTH_SECRET/.test(n) &&
        !SERVER_ENV.typescript.includes(n) &&
        !SERVER_ENV.laravel.includes(n),
    );

export function deriveEnvironment(target: ContractTarget, caps: CapabilityProfile): Environment {
  const vars: Environment['vars'] =
    target === 'supabase'
      ? [
          { name: 'SUPABASE_URL', scope: 'client' },
          { name: 'SUPABASE_ANON_KEY', scope: 'client' },
          { name: 'SUPABASE_SERVICE_ROLE_KEY', scope: 'server' },
        ]
      : SERVER_ENV[target as keyof typeof SERVER_ENV]
        ? SERVER_ENV[target as keyof typeof SERVER_ENV].map((name) => ({ name, scope: 'server' }))
        : [];
  if (caps.money.level === 'high')
    vars.push(
      { name: 'PAYMENT_SECRET_KEY', scope: 'server' },
      { name: 'PAYMENT_WEBHOOK_SECRET', scope: 'server' },
    );
  const prod = caps.ops.level === 'high';
  return {
    vars,
    backups: prod ? { rpo: '1 hour', rto: '4 hours' } : { rpo: '24 hours', rto: '24 hours' },
  };
}
