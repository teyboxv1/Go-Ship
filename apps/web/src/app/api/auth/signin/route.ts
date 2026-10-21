import { signIn } from '@go-ship/services';
import { NextResponse } from 'next/server';
import { handle } from '@/server/http';
import { jsonBody } from '@/server/route-helpers';
import { SESSION_COOKIE } from '@/server/session';
import { services } from '@/server/services';

export const runtime = 'nodejs';

export const POST = async (req: Request) => {
  const body = await jsonBody(req);
  const res = await handle(() => {
    const r = signIn(services(), body);
    return { user: r.user, expiresAt: r.expiresAt, token: r.token };
  });
  if (!res.ok) return res;
  const { user, expiresAt, token } = (await res.json()) as {
    user: unknown;
    expiresAt: string;
    token: string;
  };
  const out = NextResponse.json({ user });
  out.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: new Date(expiresAt),
  });
  return out;
};
