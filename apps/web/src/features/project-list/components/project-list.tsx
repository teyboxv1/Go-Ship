'use client';
import type { Project } from '@go-ship/schemas';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { useI18n } from '@/lib/i18n/language-provider';

const timeAgo = (iso: string, lang: string) => {
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const m = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (Math.abs(m) < 60) return rtf.format(m, 'minute');
  const h = Math.round(m / 60);
  return Math.abs(h) < 24 ? rtf.format(h, 'hour') : new Date(iso).toLocaleDateString(lang);
};

export function ProjectList({ projects }: { projects: Project[] }) {
  const { t, lang } = useI18n();
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {projects.map((p) => (
        <li key={p.id}>
          <Link
            href={
              ['input', 'extracted'].includes(p.status)
                ? `/projects/${p.id}`
                : `/projects/${p.id}/home`
            }
            className="group block h-full rounded-2xl border border-line bg-white p-4 shadow-[0_0_15px_rgba(0,0,0,0.04)] transition-all duration-200 hover:shadow-[0_0_20px_rgba(0,0,0,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <div className="mb-1 flex items-start justify-between gap-2">
              <span dir="auto" className="line-clamp-1 font-medium text-ink">
                {p.input.name}
              </span>
              <Badge tone="brand">{t.status[p.status]}</Badge>
            </div>
            <p dir="auto" className="line-clamp-2 text-sm text-ink-faint">
              {p.input.ideaText}
            </p>
            <p className="mt-2 text-xs text-ink-faint/80">{timeAgo(p.updatedAt, lang)}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
