import type { ReactNode } from 'react';

/** Small label above a section heading ("How it works", "FAQ"). */
export function Kicker({ children }: { children: ReactNode }) {
  return <p className="mb-3.5 text-sm font-medium text-acc-ink">{children}</p>;
}
