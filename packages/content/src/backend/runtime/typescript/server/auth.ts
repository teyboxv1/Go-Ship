import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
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
    advanced: { database: { generateId: () => crypto.randomUUID() } },
  });
}

export type Auth = ReturnType<typeof createAuth>;
