import type { ReactNode } from 'react';

type Tone = 'neutral' | 'brand' | 'warn' | 'danger' | 'success';
const tones: Record<Tone, string> = {
  neutral: 'bg-hover text-ink-faint',
  brand: 'bg-brand-soft text-brand',
  warn: 'bg-amber-500/10 text-amber-300',
  danger: 'bg-red-500/10 text-red-400',
  success: 'bg-emerald-500/10 text-emerald-400',
};

export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span
    className={`inline-flex shrink-0 items-center rounded-md border border-line px-1.5 py-0.5 text-[11px] font-medium ${tones[tone]}`}
  >
    {children}
  </span>
);
