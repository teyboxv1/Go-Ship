'use client';
import type { FollowUp } from '@go-ship/schemas';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/field';
import type { FollowUpChoice } from '@/lib/api-client/tech';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { CopyBlock } from './copy-block';

const KINDS: FollowUpChoice[] = ['auto', 'bug', 'change', 'feature'];

/** Iteration loop: describe what is wrong or should change → a focused follow-up prompt. */
export function FollowUpPanel({
  followUps,
  busy,
  writing,
  onWrite,
}: {
  followUps: FollowUp[];
  busy: boolean;
  writing: boolean;
  onWrite: (feedback: string, kind: FollowUpChoice) => void;
}) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const [text, setText] = useState('');
  const [kind, setKind] = useState<FollowUpChoice>('auto');
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <div>
        <h2 className="font-semibold tracking-tight text-[17px] text-ink">{d.nextTitle}</h2>
        <p className="text-sm text-ink-soft">{d.nextIntro}</p>
      </div>
      <textarea
        dir="auto"
        rows={3}
        className={inputClass}
        placeholder={d.nextPlaceholder}
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`rounded-full border px-3 py-1 text-xs ${kind === k ? 'border-brand bg-selected text-ink' : 'border-line bg-surface text-ink-soft hover:bg-hover'}`}
          >
            {d.kinds[k]}
          </button>
        ))}
      </div>
      <Button
        disabled={busy || !text.trim()}
        onClick={() => {
          onWrite(text, kind);
          setText('');
        }}
      >
        {writing ? d.writing : d.write}
      </Button>
      <div className="space-y-2">
        {[...followUps].reverse().map((f) => (
          <div key={f.id} className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={f.kind === 'bug' ? 'danger' : f.kind === 'feature' ? 'success' : 'brand'}
              >
                {d.kinds[f.kind]}
              </Badge>
              {f.featureItemId && (
                <span className="text-xs text-emerald-400">✓ {d.addedFeature}</span>
              )}
            </div>
            <CopyBlock title={f.title} note={f.feedback} content={f.prompt} maxHeight="max-h-56" />
          </div>
        ))}
      </div>
    </section>
  );
}
