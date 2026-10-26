import type { ReactNode } from 'react';

type Tone = 'neutral' | 'brand' | 'warn' | 'danger' | 'success';
const tones: Record<Tone, string> = {
  neutral: 'bg-hover text-ink-faint',
  brand: 'bg-brand-soft text-brand',
  warn: 'bg-warn/10 text-warn',
  danger: 'bg-bad/10 text-bad',
  success: 'bg-ok/10 text-ok',
};

export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span
    className={`inline-flex shrink-0 items-center rounded-md border border-line px-1.5 py-0.5 text-xs font-medium ${tones[tone]}`}
  >
    {children}
  </span>
);
