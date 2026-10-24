'use client';
import type { GeneratedPrompt } from '@go-ship/schemas';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** After confirmation: generate the frontend prompt and copy it (FR-11). */
export function PromptPanel({
  prompt,
  busy,
  generating,
  onGenerate,
  onBack,
}: {
  prompt: GeneratedPrompt | null;
  busy: boolean;
  generating: boolean;
  onGenerate: () => void;
  onBack: () => void;
}) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!prompt) return;
    await navigator.clipboard.writeText(prompt.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
      <p className="font-serif text-xl text-ink">✓ {d.confirmedTitle}</p>
      <p className="text-sm text-ink-soft">{d.confirmedBody}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={onGenerate}>
          {generating ? d.generating : prompt ? d.regenerate : d.generate}
        </Button>
        {prompt && (
          <Button variant="secondary" onClick={copy}>
            {copied ? `✓ ${d.copied}` : d.copy}
          </Button>
        )}
        <Button variant="ghost" disabled={busy} onClick={onBack}>
          ← {d.back}
        </Button>
      </div>
      {prompt && (
        <pre
          dir="ltr"
          className="thin-scroll max-h-[28rem] overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-white p-4 text-[13px] leading-relaxed text-ink"
        >
          {prompt.markdown}
        </pre>
      )}
    </div>
  );
}
