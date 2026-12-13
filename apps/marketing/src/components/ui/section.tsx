import type { ReactNode } from 'react';

/** Page-width wrapper used by every section (max 1200px, fluid side padding). */
export function Wrap({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`mx-auto w-full max-w-[1200px] px-[clamp(18px,4vw,40px)] ${className}`}>
      {children}
    </div>
  );
}

/** A landmark section with the reference's vertical rhythm; labelled by its heading id. */
export function Section({
  id,
  labelledBy,
  className = '',
  children,
}: {
  id?: string;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={`py-[clamp(72px,10vw,128px)] ${className}`}
    >
      <Wrap>{children}</Wrap>
    </section>
  );
}
