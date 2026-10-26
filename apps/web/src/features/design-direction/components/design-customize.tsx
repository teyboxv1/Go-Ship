'use client';
import type { DesignSystem } from '@go-ship/schemas';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { DesignOverrides } from '@/lib/api-client/design';
import { designDictionary } from '@/lib/i18n/design-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

export interface DesignCustomizeProps {
  design: DesignSystem;
  busy: boolean;
  onSave: (overrides: DesignOverrides) => void;
}

const field = 'h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink';

/** Tweak the chosen design: main/accent color, fonts, light/dark. */
export function DesignCustomize({ design, busy, onSave }: DesignCustomizeProps) {
  const { lang } = useI18n();
  const d = designDictionary[lang];
  const [open, setOpen] = useState(false);
  const [primary, setPrimary] = useState(design.palette.primary);
  const [accent, setAccent] = useState(design.palette.accent);
  const [headingFont, setHeading] = useState(design.fonts.heading);
  const [bodyFont, setBody] = useState(design.fonts.body);
  const [mode, setMode] = useState(design.mode);
  if (!open)
    return (
      <Button variant="secondary" size="sm" disabled={busy} onClick={() => setOpen(true)}>
        ✎ {d.customize}
      </Button>
    );
  const color = (label: string, value: string, set: (v: string) => void) => (
    <label className="flex items-center gap-2 text-sm text-ink-soft">
      <input
        type="color"
        value={value}
        onChange={(e) => set(e.target.value.toUpperCase())}
        className="h-9 w-10 cursor-pointer rounded border border-line"
      />
      {label} <span className="font-mono text-xs text-ink-faint">{value}</span>
    </label>
  );
  const text = (label: string, value: string, set: (v: string) => void) => (
    <label className="space-y-1 text-sm text-ink-soft">
      <span>{label}</span>
      <input className={field} value={value} maxLength={60} onChange={(e) => set(e.target.value)} />
    </label>
  );
  return (
    <form
      className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          primary,
          accent,
          headingFont: headingFont.trim() || undefined,
          bodyFont: bodyFont.trim() || undefined,
          mode,
        });
        setOpen(false);
      }}
    >
      {color(d.primary, primary, setPrimary)}
      {color(d.accent, accent, setAccent)}
      {text(d.headingFont, headingFont, setHeading)}
      {text(d.bodyFont, bodyFont, setBody)}
      <fieldset className="flex items-center gap-3 text-sm text-ink-soft">
        <legend className="sr-only">{d.mode}</legend>
        {(['light', 'dark'] as const).map((m) => (
          <label key={m} className="flex items-center gap-1">
            <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />
            {m === 'light' ? d.light : d.dark}
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" size="sm" disabled={busy}>
          {d.save}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          {d.cancel}
        </Button>
      </div>
    </form>
  );
}
