import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { CLIENT_ADDRESS } from './runtime/client-address';
import { accounts, sessions, users, verifications } from './db/schema';

/**
 * Sign-in with Better Auth (email + password; add social providers here). Sessions are cookies.
 * Ids are uuids so every owner column is a real foreign key to `users`.
 */
export function createAuth(
  db: unknown,
  opts: { secret: string; baseURL: string; trustedOrigins?: string[] },
) {
  return betterAuth({
    database: drizzleAdapter(db as Parameters<typeof drizzleAdapter>[0], {
      provider: 'pg',
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    emailAndPassword: { enabled: true },
    secret: opts.secret,
    baseURL: opts.baseURL,
    trustedOrigins: opts.trustedOrigins ?? [opts.baseURL],
    advanced: {
      database: { generateId: () => crypto.randomUUID() },
      // The address this server worked out (runtime/client-address.ts), never a visitor's header.
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS] },
    },
    // Always on (Better Auth alone limits only when NODE_ENV is production). In memory: with
    // several servers, set `storage: 'secondary-storage'` with a shared store (Redis/Upstash).
    rateLimit: {
      enabled: true,
      window: 60,
      max: 120,
      customRules: {
        '/sign-in/*': { window: 60, max: 10 },
        '/sign-up/*': { window: 60, max: 10 },
        '/request-password-reset': { window: 60, max: 3 },
        '/reset-password': { window: 60, max: 5 },
        '/change-password': { window: 60, max: 5 },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
