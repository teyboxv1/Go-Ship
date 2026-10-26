'use client';
import { useEffect, useState } from 'react';
import { authApi } from '@/lib/api-client/auth';
import { useI18n } from '@/lib/i18n/language-provider';

/** Shown when no AI is configured: Go Ship cannot work without AI (no fake fallback). */
export function AiStatusBanner() {
  const { t } = useI18n();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    authApi.health().then(
      (h) => setMissing(!h.configured),
      () => {},
    );
  }, []);
  if (!missing) return null;
  return (
    <div
      role="status"
      className="border-b border-red-500/25 bg-red-500/10 px-4 py-2 text-center text-xs text-red-400"
    >
      <b>{t.demoTitle}.</b> {t.demoBody}
    </div>
  );
}
