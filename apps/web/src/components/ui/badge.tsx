import type { ReactNode } from 'react';

type Tone = 'neutral' | 'brand' | 'warn' | 'danger' | 'success';
const tones: Record<Tone, string> = {
  neutral: 'bg-hover text-ink-faint',
  brand: 'bg-[#fbeee8] text-[#b0583a]',
  warn: 'bg-amber-50 text-amber-800',
  danger: 'bg-red-50 text-red-700',
  success: 'bg-emerald-50 text-emerald-700',
};

export const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span
    className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}
  >
    {children}
  </span>
);
