'use client';
import type { User } from '@go-ship/schemas';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { authApi } from '@/lib/api-client/auth';
import { projectsApi } from '@/lib/api-client/projects';
import { useI18n } from '@/lib/i18n/language-provider';

/** Header actions: projects, new idea, language switch (also updates the open project's language), sign out. */
export function HeaderMenu({ user }: { user: User | null }) {
  const { t, lang, setLang } = useI18n();
  const router = useRouter();
  const path = usePathname();
  const projectId = path.match(/^\/projects\/(prj_[\w]+)/)?.[1];

  const switchLang = async () => {
    const next = lang === 'ar' ? 'en' : 'ar';
    setLang(next);
    if (projectId) await projectsApi.update(projectId, { language: next }).catch(() => {});
  };
  const link =
    'rounded-md px-2.5 py-1 text-[13px] text-ink-faint transition-colors hover:bg-hover hover:text-ink';
  return (
    <div className="flex items-center gap-1 text-sm">
      <button className={link} onClick={switchLang} aria-label="Switch language">
        {lang === 'ar' ? 'EN' : 'عربي'}
      </button>
      {user && (
        <>
          <Link href="/projects" className={`${link} hidden sm:inline-block`}>
            {t.projects}
          </Link>
          <Link
            href="/"
            className="rounded-md bg-ink px-3 py-1 text-[13px] font-medium text-canvas hover:bg-accent-hover"
          >
            {t.newIdea}
          </Link>
          <button
            className={link}
            title={user.email}
            onClick={async () => {
              await authApi.signOut();
              router.push('/signin');
              router.refresh();
            }}
          >
            {t.signOut}
          </button>
        </>
      )}
    </div>
  );
}
