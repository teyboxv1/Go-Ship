import type { ReactNode } from 'react';

/** Surface used across screens: white, warm border, soft shadow (same family as the prompt box). */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-2xl border border-line bg-white p-4 shadow-[0_0_15px_rgba(0,0,0,0.05)] sm:p-5 ${className}`}
    >
      {children}
    </div>
  );
}
