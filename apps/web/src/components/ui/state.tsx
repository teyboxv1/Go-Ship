import type { ReactNode } from 'react';

export const Loading = ({ label = 'Loading…' }: { label?: string }) => (
  <p className="flex items-center gap-2 text-sm text-ink-faint" aria-busy="true">
    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-ink-soft" />
    {label}
  </p>
);
export const ErrorState = ({ message, action }: { message: string; action?: ReactNode }) => (
  <div
    role="alert"
    className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-400"
  >
    {message} {action}
  </div>
);
export const EmptyState = ({ title, action }: { title: string; action?: ReactNode }) => (
  <div className="rounded-xl border border-dashed border-line p-8 text-center">
    <p className="mb-3 text-sm text-ink-faint">{title}</p>
    {action}
  </div>
);
