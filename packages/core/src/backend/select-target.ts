import type {
  BlockedCapability,
  CapabilityProfile,
  TargetSelection,
  TechState,
  ToolProfile,
} from '@go-ship/schemas';

/** Words in the user's own Tech Stack choices that ask for their own API server. */
const OWN_API =
  /\b(own api|own backend|express|fastify|nestjs|hono|node api|rest api|graphql|prisma|drizzle|django|rails|laravel)\b/i;

const userBackendChoice = (tech: TechState | null) =>
  (tech?.decisions ?? [])
    .filter((d) => d.source === 'user' && (d.area === 'backend' || d.area === 'architecture'))
    .map((d) => d.choice)
    .join(' ');

/**
 * Picks where the backend lives (Phase 2, §5.2). Supabase is the default because tables + RLS +
 * transactional Postgres functions + edge functions can enforce every invariant kind we model.
 * An own API only when the user asked for it, or long multi-step workflows need server code.
 * A capability the tool cannot host is reported in `blocked` — never silently dropped.
 */
export function selectTarget(
  caps: CapabilityProfile,
  tool: ToolProfile,
  tech: TechState | null,
): TargetSelection {
  const needsBackend = (
    ['identity', 'money', 'concurrency', 'files', 'jobs', 'realtime'] as const
  ).some((k) => caps[k].level !== 'none');
  if (!needsBackend)
    return {
      target: 'none',
      reasons: [
        'No accounts, payments, bookings, uploads or saved user data — the app works without a backend.',
      ],
      blocked: [],
    };

  const targets = tool.backend?.targets ?? [];
  const reasons: string[] = [];
  const blocked: BlockedCapability[] = [];
  const asked = OWN_API.test(userBackendChoice(tech));
  const workflows =
    caps.integrations.level === 'high' && caps.jobs.level === 'high' && caps.ops.level === 'high';

  if (!targets.length) {
    blocked.push({
      capability: 'identity',
      need: 'a backend',
      why: `${tool.name} has no known backend support; build the backend in another tool or by hand.`,
    });
    return { target: 'none', reasons: ['The selected tool cannot host a backend.'], blocked };
  }

  if ((asked || workflows) && targets.includes('typescript')) {
    reasons.push(
      asked
        ? 'You chose your own API in the Tech Stack.'
        : 'Several integrations, background jobs and a production launch need server code you control.',
    );
    return { target: 'typescript', reasons, blocked };
  }

  if (targets.includes('supabase')) {
    reasons.push(
      'Supabase (managed Postgres) can enforce every rule here: constraints, row-level security, transactional database functions and edge functions.',
    );
    if (caps.concurrency.level === 'high')
      reasons.push(
        'Bookings or stock change in one database transaction, so two people cannot take the same slot or item.',
      );
    if (asked) reasons.push(`${tool.name} cannot host your own API, so Supabase is used instead.`);
    return { target: 'supabase', reasons, blocked };
  }

  // Only the tool's own database (e.g. Base44): no SQL constraints or transactions to rely on.
  reasons.push(`${tool.name} uses its own built-in database.`);
  if (caps.concurrency.level === 'high')
    blocked.push({
      capability: 'concurrency',
      need: 'atomic bookings or stock updates',
      why: 'The built-in database has no SQL transactions or unique constraints Go Ship can verify; double bookings are possible.',
    });
  if (caps.money.level === 'high')
    blocked.push({
      capability: 'money',
      need: 'server-side price checks and verified payment webhooks',
      why: 'Payment rules must run on a server; check that the built-in backend functions can do this.',
    });
  return { target: 'builtin', reasons, blocked };
}
