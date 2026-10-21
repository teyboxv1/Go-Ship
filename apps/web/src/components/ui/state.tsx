import type { ReactNode } from 'react';

export const Loading = ({ label = 'Loading…' }: { label?: string }) => (
  <p className="animate-pulse text-sm text-muted" aria-busy="true">
    {label}
  </p>
);
export const ErrorState = ({ message, action }: { message: string; action?: ReactNode }) => (
  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-danger">
    {message} {action}
  </div>
);
export const EmptyState = ({ title, action }: { title: string; action?: ReactNode }) => (
  <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
    <p className="mb-3 text-sm text-muted">{title}</p>
    {action}
  </div>
);
