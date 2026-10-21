import type { ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-surface p-4 sm:p-6 ${className}`}>
      {children}
    </div>
  );
}
