import 'server-only';
import { redirect } from 'next/navigation';
import { currentUser } from './session';

/** Page guard: signed-out visitors go to sign-in and come back afterwards (BR-01). */
export async function requireSignedIn(next: string) {
  const user = await currentUser();
  if (!user) redirect(`/signin?next=${encodeURIComponent(next)}`);
  return user;
}
