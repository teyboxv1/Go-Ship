'use client';
import { Button } from '@/components/ui/button';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** "Download all prompts": every prompt of this project as numbered .md files in one ZIP. */
export function DownloadAllBar({
  phases,
  busy,
  downloading,
  onDownload,
}: {
  phases: number;
  busy: boolean;
  downloading: boolean;
  onDownload: () => void;
}) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm font-semibold text-ink">{d.downloadAllTitle}</p>
        <p className="text-xs text-ink-faint">{d.downloadAllNote(phases)}</p>
      </div>
      <Button variant="secondary" disabled={busy} onClick={onDownload} className="w-full sm:w-auto">
        {downloading ? d.downloading : `↓ ${d.downloadAll}`}
      </Button>
    </section>
  );
}
