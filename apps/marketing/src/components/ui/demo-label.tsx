/** Marks mockups and examples as illustrative (plan §11.4: never imply a measured result). */
export function DemoLabel({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-warn-soft px-3 py-1.5 text-[12.5px] font-medium text-ink2">
      <i aria-hidden="true" className="size-1.5 rounded-full bg-warn" />
      {children}
    </span>
  );
}
