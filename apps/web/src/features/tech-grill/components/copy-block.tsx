'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** A titled text block with Copy (and optional Download as a file). */
export function CopyBlock({
  title,
  note,
  content,
  filename,
  maxHeight = 'max-h-80',
}: {
  title: string;
  note?: string;
  content: string;
  filename?: string;
  maxHeight?: string;
}) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename!.split('/').pop()!;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <div className="min-w-0 flex-1">
          <p dir="ltr" className="truncate text-sm font-semibold text-ink">
            {title}
          </p>
          {note && <p className="text-xs text-ink-faint">{note}</p>}
        </div>
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? `✓ ${d.copied}` : d.copy}
        </Button>
        {filename && (
          <Button size="sm" variant="ghost" onClick={download}>
            ↓ {d.download}
          </Button>
        )}
      </div>
      <pre
        dir="ltr"
        className={`thin-scroll ${maxHeight} overflow-auto whitespace-pre-wrap p-3 text-[12.5px] leading-relaxed text-ink`}
      >
        {content}
      </pre>
    </div>
  );
}
