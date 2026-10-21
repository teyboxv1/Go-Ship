'use client';
import { useEffect, useState } from 'react';
import { authApi } from '@/lib/api-client/auth';
import { useI18n } from '@/lib/i18n/language-provider';

/** Warns clearly when the offline demo AI is running (its results are rough by design). */
export function DemoBanner() {
  const { t } = useI18n();
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    authApi.health().then(
      (h) => setDemo(h.demo),
      () => {},
    );
  }, []);
  if (!demo) return null;
  return (
    <div
      role="status"
      className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900"
    >
      <b>{t.demoTitle}.</b> {t.demoBody}
    </div>
  );
}
