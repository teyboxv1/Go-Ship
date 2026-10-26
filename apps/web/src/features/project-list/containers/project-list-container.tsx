'use client';
import Link from 'next/link';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state';
import { useI18n } from '@/lib/i18n/language-provider';
import { ProjectList } from '../components/project-list';
import { useProjects } from '../hooks/use-projects';

/** Recent projects; with `limit`, shows a short list and a link to all. */
export function RecentProjectsContainer({ limit }: { limit?: number }) {
  const { t } = useI18n();
  const { projects, error } = useProjects();
  if (error) return <ErrorState message={error} />;
  if (!projects) return <Loading />;
  if (projects.length === 0)
    return limit ? null : (
      <EmptyState
        title={t.emptyProjects}
        action={
          <Link className="text-sm text-brand underline" href="/">
            {t.describeFirst}
          </Link>
        }
      />
    );
  const shown = limit ? projects.slice(0, limit) : projects;
  return (
    <section className="space-y-3">
      {!limit && (
        <h1 className="mb-4 font-semibold tracking-tight text-2xl font-light text-ink-soft">
          {t.projects}
        </h1>
      )}
      {limit && (
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-medium text-ink-soft">{t.recent}</h2>
          {projects.length > limit && (
            <Link href="/projects" className="text-xs text-ink-faint hover:text-ink-soft">
              {t.viewAll} ({projects.length})
            </Link>
          )}
        </div>
      )}
      <ProjectList projects={shown} />
    </section>
  );
}
