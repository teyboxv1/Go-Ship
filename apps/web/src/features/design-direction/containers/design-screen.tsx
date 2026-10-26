'use client';
import Link from 'next/link';
import { notifyProgress, stepHref } from '@/features/project-steps';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { DesignDirectionPanel } from './design-direction-panel';

/** The Design step on its own screen: pick a look, then go to the prompt. */
export function DesignScreen({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <DesignDirectionPanel projectId={projectId} onChanged={notifyProgress} />
      <div className="flex justify-end">
        <Link
          href={stepHref(projectId, 'prompt')}
          className="inline-flex h-10 items-center justify-center rounded-xl bg-accent px-4 text-sm font-medium text-white shadow-sm hover:brightness-95"
        >
          {d.designContinue} →
        </Link>
      </div>
    </div>
  );
}
