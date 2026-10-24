import type { ReactNode } from 'react';

/** Expandable Blueprint section (5.3). Open by default; the letter matches the spec's A–E layout. */
export function BpSection({
  letter,
  title,
  count,
  action,
  children,
}: {
  letter: string;
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details open className="group rounded-2xl border border-line bg-white/60">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-ink text-[10px] font-semibold text-canvas">
          {letter}
        </span>
        <h3 className="flex-1 text-[13px] font-semibold text-ink">
          {title}
          {count !== undefined && (
            <span className="ms-1 font-normal text-ink-faint">· {count}</span>
          )}
        </h3>
        {action}
        <span aria-hidden className="text-ink-faint transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="space-y-1 px-1.5 pb-2.5">{children}</div>
    </details>
  );
}
