import type { FormValues } from '../../hooks/use-project-form';

const field =
  'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-faint/70 focus:border-accent/60 focus:ring-2 focus:ring-accent/20';

export interface DetailsPanelProps {
  values: FormValues;
  errors: Record<string, string>;
  suggestedName: string;
  onChange: <K extends keyof FormValues>(key: K, value: FormValues[K]) => void;
}

/** Optional extra context, revealed by the "+" button. */
export function DetailsPanel({ values, errors, suggestedName, onChange }: DetailsPanelProps) {
  return (
    <div id="composer-details" className="grid gap-3 border-t border-line px-4 py-3 sm:grid-cols-2">
      <label className="space-y-1 text-xs text-ink-faint">
        <span>Project name</span>
        <input
          className={field}
          value={values.name}
          maxLength={80}
          placeholder={suggestedName || 'Named from your idea'}
          onChange={(e) => onChange('name', e.target.value)}
        />
        {errors.name && (
          <span role="alert" className="text-danger">
            {errors.name}
          </span>
        )}
      </label>
      <label className="space-y-1 text-xs text-ink-faint">
        <span>Preferred AI coding tool (optional)</span>
        <input
          className={field}
          value={values.preferredTool}
          maxLength={60}
          placeholder="Lovable, Cursor, Claude Code…"
          onChange={(e) => onChange('preferredTool', e.target.value)}
        />
      </label>
      <label className="space-y-1 text-xs text-ink-faint sm:col-span-2">
        <span>Reference links (optional, space or new line separated)</span>
        <textarea
          rows={2}
          className={field}
          value={values.referenceUrls}
          placeholder="https://…"
          onChange={(e) => onChange('referenceUrls', e.target.value)}
        />
        {errors.referenceUrls && (
          <span role="alert" className="text-danger">
            {errors.referenceUrls}
          </span>
        )}
      </label>
      <label className="flex items-center gap-2 text-sm text-ink-soft sm:col-span-2">
        <input
          type="checkbox"
          className="accent-[var(--color-accent)]"
          checked={values.hasExisting}
          onChange={(e) => onChange('hasExisting', e.target.checked)}
        />
        I already have something built
      </label>
      {values.hasExisting && (
        <label className="space-y-1 text-xs text-ink-faint sm:col-span-2">
          <span>What exists already?</span>
          <textarea
            dir="auto"
            rows={2}
            className={field}
            value={values.existingDescription}
            onChange={(e) => onChange('existingDescription', e.target.value)}
          />
        </label>
      )}
    </div>
  );
}
