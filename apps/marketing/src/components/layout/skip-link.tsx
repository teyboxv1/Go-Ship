/** First focusable element: jumps keyboard users past the header to the main content. */
export function SkipLink({ label, target = 'main' }: { label: string; target?: string }) {
  return (
    <a
      href={`#${target}`}
      className="absolute start-4 top-3 z-[60] -translate-y-20 rounded-full bg-ink px-4 py-2 text-sm text-bg no-underline focus:translate-y-0"
    >
      {label}
    </a>
  );
}
