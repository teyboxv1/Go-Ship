'use client';
import Link from 'next/link';
import { useI18n } from '@/lib/i18n/language-provider';
import { backendCopy } from '../copy';

/** On the prompt screen: the way to Phase 2 once the frontend is built. */
export function BackendLinkCard({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const c = backendCopy[lang];
  return (
    <Link
      href={`/projects/${encodeURIComponent(projectId)}/backend`}
      className="block rounded-xl border border-line bg-surface p-4 transition-colors hover:border-brand/50"
    >
      <p className="font-semibold text-ink">{c.title} →</p>
      <p className="mt-0.5 text-sm text-ink-soft">{c.intro}</p>
    </Link>
  );
}
