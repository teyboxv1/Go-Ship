'use client';
import type { DesignOption } from '@go-ship/schemas';
import { Button } from '@/components/ui/button';
import { designDictionary } from '@/lib/i18n/design-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { DesignPreview } from './design-preview';

export interface DesignOptionCardProps {
  option: DesignOption;
  chosen: boolean;
  busy: boolean;
  onChoose: () => void;
}

/** One design direction: preview, why it fits, contrast badge, choose button. */
export function DesignOptionCard({ option, chosen, busy, onChoose }: DesignOptionCardProps) {
  const { lang } = useI18n();
  const d = designDictionary[lang];
  const failing = option.contrast.filter((c) => !c.passes).length;
  return (
    <li
      className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 ${chosen ? 'border-accent ring-2 ring-accent/30' : 'border-line'}`}
    >
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-accent">{option.label}</p>
        <h3 className="text-sm font-semibold text-ink">{option.style.name}</h3>
        <p className="text-xs text-ink-faint">
          {option.productType} · {option.mode === 'dark' ? d.dark : d.light}
        </p>
      </div>
      <DesignPreview option={option} sample={d.sample} rtl={lang === 'ar'} />
      <ul className="list-disc space-y-0.5 ps-4 text-xs text-ink-soft">
        {option.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className={`text-xs ${failing ? 'text-amber-800' : 'text-emerald-700'}`}>
        {failing ? `⚠ ${d.contrastFixed(failing)}` : `✓ ${d.contrastOk}`}
      </p>
      <Button
        className="mt-auto"
        variant={chosen ? 'secondary' : 'primary'}
        size="sm"
        disabled={busy || chosen}
        onClick={onChoose}
      >
        {chosen ? `✓ ${d.chosen}` : d.choose}
      </Button>
    </li>
  );
}
