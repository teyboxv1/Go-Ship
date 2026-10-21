/** Serif greeting with a hand-drawn underline (decorative). */
export function Greeting() {
  return (
    <div className="animate-fade-in text-center">
      <div
        aria-hidden
        className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-ink text-canvas shadow-sm"
      >
        <svg viewBox="0 0 32 32" className="h-8 w-8">
          <path d="M7 21l9-12 9 12H7z" fill="currentColor" />
          <path
            d="M5 24.5h22"
            stroke="var(--color-accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <h1 className="font-serif text-3xl font-light tracking-tight text-ink-soft sm:text-4xl">
        What are we{' '}
        <span className="relative inline-block pb-2">
          shipping
          <svg
            aria-hidden
            viewBox="0 0 140 20"
            preserveAspectRatio="none"
            className="absolute -bottom-1 -left-[5%] h-[18px] w-[110%] text-accent"
          >
            <path
              d="M3 14 C 35 4, 75 4, 137 11"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </span>{' '}
        today?
      </h1>
      <p className="mt-3 text-sm text-ink-faint">
        Describe your idea in your own words. Go Ship will turn it into a plan your AI coding tool
        can build.
      </p>
    </div>
  );
}
