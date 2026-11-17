'use client';
import { useState } from 'react';
import { CopyButton } from '@/components/ui/copy-button';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** One build phase: plain summary, copy, "done" tick, and the raw prompt behind "Show prompt". */
export function PhaseCard({
  n,
  total,
  title,
  summary,
  markdown,
  done,
  isNext,
  busy,
  onDone,
  onDownload,
}: {
  n: number;
  total: number;
  title: string;
  summary: string;
  markdown: string;
  done: boolean;
  isNext: boolean;
  busy: boolean;
  onDone: (done: boolean) => void;
  onDownload: () => void;
}) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  const [open, setOpen] = useState(false);
  return (
    <li
      className={`rounded-xl border bg-surface p-4 ${isNext ? 'border-brand/50' : 'border-line'} ${done ? 'bg-emerald-500/10' : ''}`}
    >
      <div className="flex flex-wrap items-start gap-3">
        <label className="mt-0.5 flex cursor-pointer items-center gap-2 text-xs text-ink-faint">
          <input
            type="checkbox"
            className="h-5 w-5 accent-emerald-500"
            checked={done}
            disabled={busy}
            onChange={(e) => onDone(e.target.checked)}
          />
          <span className="sr-only sm:not-sr-only">{d.markDone}</span>
        </label>
        <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
          <p className="text-xs text-ink-faint">{d.phase(n, total)}</p>
          <p
            dir="ltr"
            className={`font-semibold text-ink ${done ? 'line-through opacity-70' : ''}`}
          >
            {title}
          </p>
          {summary && (
            <p dir="auto" className="mt-0.5 text-sm text-ink-soft">
              {summary}
            </p>
          )}
        </div>
        <div className="flex w-full items-center gap-1 ps-7 sm:w-auto sm:ps-0">
          <CopyButton text={markdown} label={d.copy} copiedLabel={d.copied} />
          <button
            className="h-8 rounded-xl px-3 text-[13px] text-ink-faint hover:bg-hover hover:text-ink-soft disabled:opacity-50"
            disabled={busy}
            onClick={onDownload}
          >
            ↓ {d.downloadPhase}
          </button>
          <button
            className="h-8 rounded-xl px-3 text-[13px] text-ink-faint hover:bg-hover hover:text-ink-soft"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? d.hidePrompt : d.showPrompt}
          </button>
        </div>
      </div>
      {open && (
        <pre
          dir="ltr"
          className="thin-scroll mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-canvas p-3 text-[12.5px] leading-relaxed text-ink"
        >
          {markdown}
        </pre>
      )}
    </li>
  );
}
