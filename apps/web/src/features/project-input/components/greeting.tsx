'use client';
import { useI18n } from '@/lib/i18n/language-provider';

/** Plain, confident headline and one line of explanation. */
export function Greeting() {
  const { t } = useI18n();
  return (
    <div className="animate-fade-in text-center">
      <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-[2.5rem] sm:leading-tight">
        {t.headline}
      </h1>
      <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-ink-faint">
        {t.subhead}
      </p>
    </div>
  );
}
