'use client';
import { CopyBlock } from '@/features/tech-grill';
import { Loading } from '@/components/ui/state';
import type { ProjectFile } from '@/lib/api-client/tech';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** Full prompt and project files, folded away for people who want them. */
export function OtherFormats({
  full,
  files,
  loadingFiles,
  onLoadFiles,
}: {
  full: string;
  files: ProjectFile[] | null;
  loadingFiles: boolean;
  onLoadFiles: () => void;
}) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  return (
    <details
      className="group rounded-2xl border border-line bg-white/70 p-4"
      onToggle={(e) => {
        if ((e.target as HTMLDetailsElement).open && !files && !loadingFiles) onLoadFiles();
      }}
    >
      <summary className="cursor-pointer list-none text-sm font-semibold text-ink">
        <span className="me-1 inline-block transition-transform group-open:rotate-90">›</span>
        {d.otherFormats}
      </summary>
      <div className="mt-3 space-y-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-ink">{d.fullPrompt}</p>
          <CopyBlock title="prompt.md" content={full} filename="prompt.md" maxHeight="max-h-72" />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-ink">{d.projectFiles}</p>
          <p className="text-xs text-ink-faint">{d.filesNote}</p>
          {loadingFiles && <Loading />}
          {files?.map((f) => (
            <CopyBlock
              key={f.path}
              title={f.path}
              note={f.purpose}
              content={f.content}
              filename={f.path}
              maxHeight="max-h-56"
            />
          ))}
        </div>
      </div>
    </details>
  );
}
