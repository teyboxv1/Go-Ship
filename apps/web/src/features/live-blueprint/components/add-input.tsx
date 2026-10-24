'use client';
import { useState } from 'react';

/** "+ Add …" link that opens a one-line input. */
export function AddInput({
  label,
  placeholder,
  onAdd,
  disabled,
}: {
  label: string;
  placeholder?: string;
  onAdd: (text: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  if (!open)
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="rounded-md px-2.5 py-1 text-xs text-accent hover:bg-hover disabled:opacity-50"
      >
        + {label}
      </button>
    );
  const submit = () => {
    if (text.trim()) onAdd(text.trim());
    setText('');
    setOpen(false);
  };
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1">
      <input
        dir="auto"
        autoFocus
        aria-label={label}
        placeholder={placeholder ?? label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') setOpen(false);
        }}
        className="min-w-0 flex-1 rounded-md border border-line bg-white px-2 py-1 text-sm outline-none focus:border-accent/50"
      />
      <button type="button" onClick={submit} className="text-xs text-accent">
        ✓
      </button>
    </div>
  );
}
