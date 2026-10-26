'use client';
import type { ProjectStep } from '@go-ship/schemas';
import Link from 'next/link';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

const tone = {
  done: 'bg-emerald-500/10 text-emerald-400',
  current: 'bg-selected text-ink',
  open: 'bg-hover text-ink-faint',
  locked: 'bg-hover text-ink-faint/70',
} as const;

/** One step on the project home: what it is, its status, and a link. */
export function StepCard({
  step,
  n,
  href,
  detail,
}: {
  step: ProjectStep;
  n: number;
  href: string;
  detail: string;
}) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  const locked = step.status === 'locked';
  const inner = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">
          <span className="me-2 text-ink-faint">{n}</span>
          {d.steps[step.id]}
        </p>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${tone[step.status]}`}>
          {step.status === 'done' ? '✓ ' : ''}
          {d.status[step.status]}
        </span>
      </div>
      <p className="mt-1 text-[13px] text-ink-soft">{d.stepAbout[step.id]}</p>
      {detail && <p className="mt-2 text-xs text-ink-faint">{detail}</p>}
    </>
  );
  const cls = `block rounded-xl border p-4 transition-colors ${step.status === 'current' ? 'border-brand/50 bg-surface ' : 'border-line bg-surface'} ${locked ? 'opacity-60' : 'hover:border-brand/40'}`;
  return locked ? (
    <div className={cls} aria-disabled>
      {inner}
    </div>
  ) : (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  );
}
