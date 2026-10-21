import { signOut } from '@go-ship/services';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '@/server/session';
import { services } from '@/server/services';

export const runtime = 'nodejs';

export const POST = async () => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) signOut(services(), token);
  const out = NextResponse.json({ ok: true });
  out.cookies.delete(SESSION_COOKIE);
  return out;
};
