import type { ReactNode } from 'react';
import { LogoMark } from '@/components/ui/icons';

/** Go Ship's turn in the conversation: avatar + free-width content. */
export function AssistantMessage({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex animate-fade-in gap-3 ${className}`}>
      <div
        aria-hidden
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-ink"
      >
        <LogoMark className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1 space-y-3 text-[15px] leading-relaxed text-ink">
        {children}
      </div>
    </div>
  );
}

/** The user's turn: right-aligned bubble. */
export function UserMessage({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="group flex animate-fade-in flex-col items-end gap-1">
      <div
        dir="auto"
        className="max-w-[85%] whitespace-pre-wrap break-words rounded-xl rounded-ee-md bg-hover px-4 py-2.5 text-[15px] leading-relaxed text-ink"
      >
        {children}
      </div>
      {actions}
    </div>
  );
}

export const Thinking = ({ label }: { label: string }) => (
  <AssistantMessage>
    <p className="flex items-center gap-2 text-sm text-ink-faint">
      <span className="flex gap-1" aria-hidden>
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-faint [animation-delay:-0.3s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-faint [animation-delay:-0.15s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-faint" />
      </span>
      {label}
    </p>
  </AssistantMessage>
);
