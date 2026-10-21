'use client';
import { IDEA_MAX_CHARS } from '@go-ship/schemas';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { FormValues } from '../../hooks/use-project-form';
import { DetailsPanel } from './details-panel';
import { ArrowUpIcon, PlusIcon } from './icons';
import { EXPERTISE, PROJECT_TYPES } from './options';
import { PillSelect } from './pill-select';

export interface IdeaComposerProps {
  values: FormValues;
  errors: Record<string, string>;
  submitting: boolean;
  canSubmit: boolean;
  suggestedName: string;
  onChange: <K extends keyof FormValues>(key: K, value: FormValues[K]) => void;
  onSubmit: () => void;
}

const MAX_HEIGHT = 384; // grows with content up to 24rem, then scrolls

/** Prompt-style idea input. Presentational: all values and actions come from props. */
export function IdeaComposer({
  values,
  errors,
  submitting,
  canSubmit,
  suggestedName,
  onChange,
  onSubmit,
}: IdeaComposerProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [showDetails, setShowDetails] = useState(
    values.hasExisting || !!values.referenceUrls || !!values.name,
  );

  // Grow with content (and re-measure when the width changes, e.g. phone rotation).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
      el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden';
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement ?? el);
    return () => ro.disconnect();
  }, [values.ideaText]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (canSubmit) onSubmit();
    }
  };

  const count = values.ideaText.length;
  const nearLimit = count > IDEA_MAX_CHARS * 0.8;
  const iconBtn =
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-faint transition-colors duration-200 hover:bg-hover hover:text-ink-soft active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50';

  return (
    <div
      className="relative z-10 flex cursor-text flex-col rounded-2xl border border-line bg-white shadow-[0_0_15px_rgba(0,0,0,0.08)] transition-shadow duration-200 hover:shadow-[0_0_20px_rgba(0,0,0,0.12)] focus-within:shadow-[0_0_25px_rgba(0,0,0,0.15)]"
      onClick={(e) => e.target === e.currentTarget && ref.current?.focus()}
    >
      <div className="flex flex-col gap-2 px-3 pb-2 pt-3">
        <label htmlFor="ideaText" className="sr-only">
          Describe your idea
        </label>
        <textarea
          id="ideaText"
          ref={ref}
          dir="auto"
          rows={2}
          value={values.ideaText}
          onChange={(e) => onChange('ideaText', e.target.value)}
          onKeyDown={onKeyDown}
          aria-invalid={!!errors.ideaText}
          aria-describedby={errors.ideaText ? 'idea-error' : 'idea-hint'}
          placeholder="Describe what you want to build — who it's for, what they can do, and what matters most…"
          className="block min-h-[3.25rem] w-full resize-none border-0 bg-transparent pl-1 text-[16px] leading-relaxed text-ink outline-none placeholder:text-ink-faint/80"
        />
        <div className="flex w-full items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            <button
              type="button"
              aria-label={showDetails ? 'Hide extra details' : 'Add extra details'}
              aria-expanded={showDetails}
              aria-controls="composer-details"
              className={`${iconBtn} ${showDetails ? 'rotate-45 bg-hover text-ink-soft' : ''}`}
              onClick={() => setShowDetails((s) => !s)}
            >
              <PlusIcon />
            </button>
            <PillSelect
              id="projectType"
              label="Project type"
              value={values.projectType}
              options={PROJECT_TYPES}
              onChange={(v) => onChange('projectType', v)}
            />
            <PillSelect
              id="expertise"
              label="Your experience"
              value={values.expertise}
              options={EXPERTISE}
              onChange={(v) => onChange('expertise', v)}
            />
          </div>
          {nearLimit && (
            <span
              className={`shrink-0 text-xs tabular-nums ${count > IDEA_MAX_CHARS ? 'text-danger' : 'text-ink-faint'}`}
            >
              {count.toLocaleString()}/{IDEA_MAX_CHARS.toLocaleString()}
            </span>
          )}
          <button
            type="button"
            aria-label="Save idea"
            disabled={!canSubmit}
            onClick={onSubmit}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-white transition-all duration-200 hover:brightness-95 active:scale-95 disabled:cursor-default disabled:bg-accent/30 disabled:text-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2"
          >
            {submitting ? (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : (
              <ArrowUpIcon />
            )}
          </button>
        </div>
      </div>
      {showDetails && (
        <DetailsPanel
          values={values}
          errors={errors}
          suggestedName={suggestedName}
          onChange={onChange}
        />
      )}
    </div>
  );
}
