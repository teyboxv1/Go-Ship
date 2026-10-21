import 'server-only';
import { forUser, requireUser, userForSession, type ServiceContext } from '@go-ship/services';
import type { User } from '@go-ship/schemas';
import { cookies } from 'next/headers';
import { services } from './services';

export const SESSION_COOKIE = 'gs_session';

/** Signed-in user for server components (null when signed out). */
export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return userForSession(services(), token);
}

/** Service context acting as the signed-in user; throws UNAUTHORIZED otherwise (BR-01). */
export async function userContext(): Promise<ServiceContext> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = requireUser(services(), token);
  return forUser(services(), user.id);
}
