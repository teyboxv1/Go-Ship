'use client';
import type { ProjectProgress, StepId } from '@go-ship/schemas';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** Idea · Grill Up · Tech · Design · Prompt · Build — where the user is and what is done. */
export function StepBar({
  progress,
  active,
  hrefFor,
  homeHref,
}: {
  progress: ProjectProgress | null;
  active: StepId | null;
  hrefFor: (s: StepId) => string;
  homeHref: string;
}) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  const navRef = useRef<HTMLElement>(null);
  // On narrow screens the bar scrolls sideways: keep the current step in view.
  useEffect(() => {
    navRef.current
      ?.querySelector('[aria-current="step"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [active, progress]);
  return (
    <div className="flex h-12 items-center gap-4 border-b border-line bg-canvas px-4 sm:px-6">
      <Link
        href={homeHref}
        dir="auto"
        className="hidden max-w-[14rem] shrink-0 truncate text-sm font-semibold text-ink hover:underline md:block"
        title={d.homeTitle}
      >
        {progress?.projectName ?? '…'}
      </Link>
      <nav
        ref={navRef}
        aria-label={d.stepsLabel}
        className="thin-scroll min-w-0 flex-1 overflow-x-auto"
      >
        <ol className="flex items-center gap-1 whitespace-nowrap text-[13px]">
          {(progress?.steps ?? []).map((s, i) => {
            const isActive = s.id === active;
            const locked = s.status === 'locked';
            const dot =
              s.status === 'done' ? (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/15 text-[10px] text-emerald-400">
                  ✓
                </span>
              ) : (
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${isActive || s.status === 'current' ? 'bg-brand font-semibold text-canvas' : 'border border-line-strong text-ink-faint'}`}
                >
                  {i + 1}
                </span>
              );
            const body = (
              <>
                {dot}
                <span>{d.steps[s.id]}</span>
              </>
            );
            const cls = `flex items-center gap-1.5 rounded-md px-2 py-1 ${isActive ? 'bg-raised font-medium text-ink' : locked ? 'cursor-not-allowed text-ink-faint/60' : 'text-ink-soft hover:bg-hover'}`;
            return (
              <li key={s.id} className="flex items-center gap-1">
                {i > 0 && <span className="h-px w-3 bg-line" aria-hidden />}
                {locked ? (
                  <span className={cls} aria-disabled title={d.status.locked}>
                    {body}
                  </span>
                ) : (
                  <Link
                    href={hrefFor(s.id)}
                    className={cls}
                    aria-current={isActive ? 'step' : undefined}
                  >
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
