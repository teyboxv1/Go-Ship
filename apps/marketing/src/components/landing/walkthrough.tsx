'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { rovingKeyDown } from '@/components/ui/roving-keys';

export interface WalkthroughView {
  title: string;
  stage: string;
  body: string;
  /** Server-rendered example for the step. */
  example: ReactNode;
}

interface Labels {
  stepsLabel: string;
  back: string;
  next: string;
  restart: string;
}

/**
 * The four-step walkthrough: a vertical step list (tabs pattern; a scrolling row on narrow
 * screens) beside the selected step, with Back/Next and a progress bar.
 */
export function Walkthrough({ steps, labels }: { steps: WalkthroughView[]; labels: Labels }) {
  const [current, setCurrent] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();
  const last = steps.length - 1;
  const onKeyDown = rovingKeyDown(current, steps.length, setCurrent, tabs.current, true);

  // On narrow screens the steps are a scrolling row: keep the selected one fully visible.
  // Skipped on first render, so loading the page never scrolls it.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    // Align to the row start: that is a snap point, so scroll snapping keeps it there.
    tabs.current[current]?.scrollIntoView({ block: 'nearest', inline: 'start' });
  }, [current]);

  return (
    <div className="grid gap-7 min-[861px]:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
      <div
        role="tablist"
        aria-label={labels.stepsLabel}
        aria-orientation="vertical"
        className="gs-steps flex gap-1.5 max-[860px]:snap-x max-[860px]:snap-mandatory max-[860px]:overflow-x-auto max-[860px]:pb-1 min-[861px]:flex-col"
      >
        {steps.map((step, n) => (
          <button
            key={step.title}
            ref={(el) => {
              tabs.current[n] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-s${n}`}
            aria-controls={`${base}-v${n}`}
            aria-selected={n === current}
            tabIndex={n === current ? 0 : -1}
            onClick={() => setCurrent(n)}
            onKeyDown={onKeyDown}
            className="gs-step flex min-h-14 shrink-0 cursor-pointer snap-start items-center gap-3.5 rounded-xl border border-transparent bg-transparent px-4 py-2.5 text-start text-ink transition-colors duration-200 hover:bg-card/60 aria-selected:border-line aria-selected:bg-card"
          >
            <span className="gs-step-n" aria-hidden="true">
              {n + 1}
            </span>
            <span>
              <b className="block text-[15px] font-semibold">{step.title}</b>
              <small className="block text-[13px] text-ink3">{step.stage}</small>
            </span>
          </button>
        ))}
      </div>

      {steps.map((step, n) => (
        <div
          key={step.title}
          role="tabpanel"
          id={`${base}-v${n}`}
          aria-labelledby={`${base}-s${n}`}
          hidden={n !== current}
          className="flex min-h-[340px] flex-col rounded-2xl border border-line bg-card p-[clamp(20px,3vw,32px)]"
        >
          <h3 className="mb-2 text-[28px]">{step.title}</h3>
          <p className="max-w-[52ch] text-ink2">{step.body}</p>
          <div className="gs-fade mt-[22px] flex-1">{step.example}</div>
          <div className="mt-[22px] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCurrent(n - 1)}
              className={`${buttonClasses('secondary', 'sm')} cursor-pointer ${n === 0 ? 'invisible' : ''}`}
              tabIndex={n === 0 ? -1 : 0}
              aria-hidden={n === 0}
            >
              <span aria-hidden="true" className="gs-flip">
                ←
              </span>
              {labels.back}
            </button>
            <div
              aria-hidden="true"
              className="h-[3px] max-w-[220px] flex-1 overflow-hidden rounded-full bg-line"
            >
              <i
                className="block h-full rounded-full bg-acc transition-[width] duration-300"
                style={{ width: `${((n + 1) / steps.length) * 100}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const target = n === last ? 0 : n + 1;
                setCurrent(target);
                tabs.current[target]?.focus();
              }}
              className={`${buttonClasses('primary', 'sm')} cursor-pointer`}
            >
              {n === last ? labels.restart : labels.next}
              <span aria-hidden="true" className={n === last ? '' : 'gs-flip'}>
                {n === last ? '↺' : '→'}
              </span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
