'use client';
import { useState } from 'react';

export interface InlineEditProps {
  value: string;
  onSave: (value: string) => void;
  disabled?: boolean;
  className?: string;
  label: string;
}

/** Text that becomes an input on click. Enter saves, Escape cancels; empty or unchanged text is ignored. */
export function InlineEdit({ value, onSave, disabled, className = '', label }: InlineEditProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editing)
    return (
      <button
        type="button"
        dir="auto"
        disabled={disabled}
        aria-label={`${label}: ${value}`}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        className={`min-w-0 break-words rounded text-start hover:bg-hover/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-default ${className}`}
      >
        {value}
      </button>
    );
  const save = () => {
    setEditing(false);
    const v = draft.trim();
    if (v && v !== value) onSave(v);
  };
  return (
    <input
      dir="auto"
      autoFocus
      aria-label={label}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') save();
        if (e.key === 'Escape') setEditing(false);
      }}
      className={`min-w-0 flex-1 rounded-md border border-brand/40 bg-surface px-1.5 py-0.5 text-sm text-ink outline-none ${className}`}
    />
  );
}
