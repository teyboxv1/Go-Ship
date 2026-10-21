import { NextResponse } from 'next/server';
import { services } from '@/server/services';

export const runtime = 'nodejs';

/** Lets the UI warn when the offline demo AI is in use. */
export const GET = () =>
  NextResponse.json({ ai: services().ai.model, demo: !services().ai.canInterview });
