'use client';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowUpIcon } from './icons';

export interface PromptBoxProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  canSubmit: boolean;
  submitting?: boolean;
  sendLabel?: string;
  /** Toolbar items left of the send button (pills, icon buttons). */
  toolbar?: ReactNode;
  /** Content under the toolbar inside the card (e.g. details panel). */
  footer?: ReactNode;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  /** Change this number to move focus into the box (e.g. "Add more details"). */
  focusKey?: number;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

const MAX_HEIGHT = 320;

/** The Claude-style prompt card used for every text entry in Go Ship. Enter sends, Shift+Enter = new line. */
export function PromptBox(p: PromptBoxProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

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
  }, [p.value]);

  useEffect(() => {
    if (p.autoFocus || p.focusKey) ref.current?.focus();
  }, [p.autoFocus, p.focusKey]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (p.canSubmit) p.onSubmit();
    }
  };

  return (
    <div
      className="relative flex cursor-text flex-col rounded-2xl border border-line bg-white shadow-[0_0_15px_rgba(0,0,0,0.08)] transition-shadow duration-200 hover:shadow-[0_0_20px_rgba(0,0,0,0.12)] focus-within:shadow-[0_0_25px_rgba(0,0,0,0.15)]"
      onClick={(e) => e.target === e.currentTarget && ref.current?.focus()}
    >
      <div className="flex flex-col gap-2 px-3 pb-2 pt-3">
        <label htmlFor={p.id} className="sr-only">
          {p.label}
        </label>
        <textarea
          id={p.id}
          ref={ref}
          dir="auto"
          rows={1}
          value={p.value}
          placeholder={p.placeholder}
          aria-invalid={p.invalid || undefined}
          aria-describedby={p.describedBy}
          onChange={(e) => p.onChange(e.target.value)}
          onKeyDown={onKeyDown}
          className="thin-scroll block min-h-[2.5rem] w-full resize-none border-0 bg-transparent pl-1 text-[16px] leading-relaxed text-ink outline-none placeholder:text-ink-faint/80"
        />
        <div className="flex w-full items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">{p.toolbar}</div>
          <button
            type="button"
            aria-label={p.sendLabel ?? 'Send'}
            disabled={!p.canSubmit}
            onClick={p.onSubmit}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-white transition-all duration-200 hover:brightness-95 active:scale-95 disabled:cursor-default disabled:bg-accent/30 disabled:text-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2"
          >
            {p.submitting ? (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : (
              <ArrowUpIcon />
            )}
          </button>
        </div>
      </div>
      {p.footer}
    </div>
  );
}

/** Square icon button used in prompt toolbars. */
export const toolbarIconClass =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-[13px] text-ink-faint transition-colors duration-200 hover:bg-hover hover:text-ink-soft active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-40';
