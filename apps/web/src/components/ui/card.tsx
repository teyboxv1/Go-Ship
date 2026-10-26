import type { ReactNode } from 'react';

/** Surface used across screens: dark card with a hairline border. */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-line bg-surface p-4 sm:p-5 ${className}`}>
      {children}
    </div>
  );
}
