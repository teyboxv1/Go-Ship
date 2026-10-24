import type { ReactNode } from 'react';

/** Mobile web: the Live Blueprint opens as a side drawer over the questions (5.6). */
export function BlueprintDrawer({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-40 md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <button className="absolute inset-0 bg-ink/30" aria-label="Close" onClick={onClose} />
      <div className="absolute inset-y-0 end-0 w-[92%] max-w-md animate-fade-in bg-[#f7f6f1] shadow-xl">
        {children}
      </div>
    </div>
  );
}
