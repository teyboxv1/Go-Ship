'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** The prompt to paste into the AI coding tool, with a Copy button. */
export function PromptCopy({
  title,
  content,
  copyLabel,
  copiedLabel,
}: {
  title: string;
  content: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked — the text is still selectable */
    }
  };
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-canvas px-3 py-2">
        <span className="text-sm font-medium text-ink">{title}</span>
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? `✓ ${copiedLabel}` : copyLabel}
        </Button>
      </div>
      <pre
        dir="auto"
        className="thin-scroll max-h-72 overflow-auto whitespace-pre-wrap bg-surface p-3 text-xs leading-relaxed text-ink-soft"
      >
        {content}
      </pre>
    </div>
  );
}
