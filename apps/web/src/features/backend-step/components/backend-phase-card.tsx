'use client';
import { useState } from 'react';
import { CopyButton } from '@/components/ui/copy-button';

/** One backend phase: summary, copy, and the prompt behind "Show prompt". */
export function BackendPhaseCard({
  n,
  total,
  title,
  summary,
  markdown,
  copy,
}: {
  n: number;
  total: number;
  title: string;
  summary: string;
  markdown: string;
  copy: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-faint">
            {copy.phase} {n} / {total}
          </p>
          <p dir="ltr" className="font-semibold text-ink">
            {title}
          </p>
          <p dir="auto" className="mt-0.5 text-sm text-ink-soft">
            {summary}
          </p>
        </div>
        <CopyButton text={markdown} label={copy.copy!} copiedLabel={copy.copied!} />
      </div>
      <button
        type="button"
        className="mt-2 text-xs text-brand underline"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? copy.hide : copy.show}
      </button>
      {open && (
        <pre
          dir="ltr"
          className="thin-scroll mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-canvas p-3 text-xs leading-relaxed text-ink-soft"
        >
          {markdown}
        </pre>
      )}
    </li>
  );
}
