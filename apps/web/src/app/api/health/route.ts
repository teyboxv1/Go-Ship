import { NextResponse } from 'next/server';
import { services } from '@/server/services';

export const runtime = 'nodejs';

/** Lets the UI warn when no AI is configured (Go Ship never runs without AI). */
export const GET = () =>
  NextResponse.json({ ai: services().ai.model, configured: services().ai.model !== 'none' });
