'use client';
import { useRouter } from 'next/navigation';
import { ErrorState } from '@/components/ui/state';
import { InputComposer } from '@/features/conversation';
import { useI18n } from '@/lib/i18n/language-provider';
import { Greeting } from '../components/greeting';
import { useStart } from '../hooks/use-start';

/** 5.1 Initial screen: headline, description, large input, +, project type, send. */
export function ProjectInputContainer() {
  const router = useRouter();
  const { t } = useI18n();
  const s = useStart((id) => router.push(`/projects/${id}`));
  return (
    <section className="flex flex-col items-center px-4 pt-[11vh]">
      <div className="mb-8 w-full max-w-3xl sm:mb-10">
        <Greeting />
      </div>
      <div className="w-full max-w-2xl animate-fade-in">
        <InputComposer
          text={s.text}
          onText={s.setText}
          onSend={s.send}
          sending={s.sending}
          attachments={s.attachments}
          projectType={s.projectType}
          onType={s.setProjectType}
          placeholder={t.placeholder}
          autoFocus
        />
        <p className="mt-3 hidden text-center text-xs text-ink-faint sm:block">{t.enterHint}</p>
        {s.error && (
          <div className="mt-3">
            <ErrorState message={s.error} />
          </div>
        )}
      </div>
    </section>
  );
}
