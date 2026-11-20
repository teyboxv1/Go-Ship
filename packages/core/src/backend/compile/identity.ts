/**
 * Where signed-in users live, for the shared Postgres core (ADR 003).
 * Supabase: its `auth.users` table, and `auth.uid()` fills owner columns by default.
 * Own servers (TypeScript, Laravel): the app's own `users` table; the app sets owner columns itself.
 */
export interface Identity {
  /** Table that owner columns reference. */
  users: string;
  /** Default for owner columns and profile ids (null = the server code sets them). */
  uid: string | null;
}

export const SUPABASE_IDENTITY: Identity = { users: 'auth.users', uid: 'auth.uid()' };
export const OWN_SERVER_IDENTITY: Identity = { users: 'public.users', uid: null };
