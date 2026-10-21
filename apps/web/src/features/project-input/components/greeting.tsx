'use client';
import { LogoMark } from '@/components/ui/icons';
import { useI18n } from '@/lib/i18n/language-provider';

/** Serif headline with a hand-drawn underline. */
export function Greeting() {
  const { t, lang } = useI18n();
  const words = t.headline.split(' ');
  const last = words.pop() ?? '';
  return (
    <div className="animate-fade-in text-center">
      <div
        aria-hidden
        className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-canvas shadow-sm"
      >
        <LogoMark className="h-7 w-7" />
      </div>
      <h1 className="font-serif text-3xl font-light tracking-tight text-ink-soft sm:text-[2.6rem] sm:leading-tight">
        {lang === 'ar' ? (
          t.headline
        ) : (
          <>
            {words.join(' ')}{' '}
            <span className="relative inline-block pb-2">
              {last}
              <svg
                aria-hidden
                viewBox="0 0 140 20"
                preserveAspectRatio="none"
                className="absolute -bottom-1 -left-[3%] h-[16px] w-[106%] text-accent"
              >
                <path
                  d="M3 14 C 35 4, 75 4, 137 11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </>
        )}
      </h1>
      <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-ink-faint">
        {t.subhead}
      </p>
    </div>
  );
}
