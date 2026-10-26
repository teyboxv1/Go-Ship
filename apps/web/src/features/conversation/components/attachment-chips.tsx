'use client';
import { useI18n } from '@/lib/i18n/language-provider';
import type { PendingFile } from '../hooks/use-attachments';

const icon = (name: string) =>
  /\.(png|jpe?g|webp)$/i.test(name) ? '🖼️' : /\.pdf$/i.test(name) ? '📕' : '📄';

/** Picked files with upload progress, errors and remove buttons. */
export function AttachmentChips({
  files,
  onRemove,
}: {
  files: PendingFile[];
  onRemove: (localId: string) => void;
}) {
  const { t } = useI18n();
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-2 border-t border-line px-3 py-2.5">
      {files.map((f) => (
        <li
          key={f.localId}
          className={`relative flex max-w-[16rem] items-center gap-2 overflow-hidden rounded-lg border px-2.5 py-1.5 text-xs ${f.status === 'failed' ? 'border-red-500/25 bg-red-500/10 text-red-400' : 'border-line bg-canvas text-ink-soft'}`}
        >
          <span aria-hidden>{icon(f.name)}</span>
          <span className="min-w-0">
            <span dir="auto" className="block truncate font-medium">
              {f.name}
            </span>
            <span className="block text-[11px] opacity-80">
              {f.status === 'uploading'
                ? `${t.uploading} ${f.progress}%`
                : f.status === 'failed'
                  ? f.error
                  : '✓'}
            </span>
          </span>
          <button
            type="button"
            className="ms-1 rounded px-1 text-ink-faint hover:bg-hover hover:text-ink"
            aria-label={`${t.remove} ${f.name}`}
            onClick={() => onRemove(f.localId)}
          >
            ✕
          </button>
          {f.status === 'uploading' && (
            <span
              className="absolute inset-x-0 bottom-0 h-0.5 bg-brand transition-all"
              style={{ width: `${f.progress}%` }}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
