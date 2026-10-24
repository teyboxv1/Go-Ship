'use client';
import type { GeneratedPrompt } from '@go-ship/schemas';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { ProjectFile } from '@/lib/api-client/tech';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { CopyBlock } from './copy-block';

type Tab = 'full' | 'phases' | 'files';

/** After confirmation: generate the prompt — full, phased, or as project files (FR-11). */
export function PromptPanel({
  prompt,
  files,
  busy,
  generating,
  onGenerate,
  onBack,
}: {
  prompt: GeneratedPrompt | null;
  files: ProjectFile[];
  busy: boolean;
  generating: boolean;
  onGenerate: () => void;
  onBack: () => void;
}) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const [tab, setTab] = useState<Tab>('phases');
  const tabs: [Tab, string][] = [
    ['phases', d.tabPhases],
    ['full', d.tabFull],
    ['files', d.tabFiles],
  ];
  return (
    <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
      <p className="font-serif text-xl text-ink">✓ {d.confirmedTitle}</p>
      <p className="text-sm text-ink-soft">{d.confirmedBody}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={onGenerate}>
          {generating ? d.generating : prompt ? d.regenerate : d.generate}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onBack}>
          ← {d.back}
        </Button>
      </div>
      {prompt && (
        <>
          <div
            role="tablist"
            className="inline-flex flex-wrap rounded-xl bg-white/70 p-0.5 text-[13px]"
          >
            {tabs.map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`h-8 rounded-[10px] px-3 ${tab === k ? 'bg-white text-ink shadow-sm' : 'text-ink-faint hover:text-ink-soft'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'full' && (
            <CopyBlock
              title="prompt.md"
              content={prompt.markdown}
              filename="prompt.md"
              maxHeight="max-h-[28rem]"
            />
          )}
          {tab === 'phases' && (
            <div className="space-y-2">
              <p className="text-xs text-ink-faint">{d.phasesNote}</p>
              {prompt.phases.map((p, i) => (
                <CopyBlock
                  key={p.title}
                  title={`${i + 1}. ${p.title}`}
                  content={p.markdown}
                  maxHeight="max-h-56"
                />
              ))}
            </div>
          )}
          {tab === 'files' && (
            <div className="space-y-2">
              <p className="text-xs text-ink-faint">{d.filesNote}</p>
              {files.map((f) => (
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
          )}
        </>
      )}
    </div>
  );
}
