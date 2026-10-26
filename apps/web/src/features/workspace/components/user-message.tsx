'use client';
import type { Attachment, Message, Reference } from '@go-ship/schemas';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/field';
import { PencilIcon } from '@/components/ui/icons';
import { useI18n } from '@/lib/i18n/language-provider';
import { UserMessage } from './message';

export interface UserTurnProps {
  message: Message;
  attachments: Attachment[];
  references: Reference[];
  busy: boolean;
  onEdit: (messageId: string, text: string) => void;
}

/** A user message with its files and links (with read status) — editable (FR-10). */
export function UserTurn({ message: m, attachments, references, busy, onEdit }: UserTurnProps) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.text);
  const files = attachments.filter((a) => m.attachmentIds.includes(a.id));
  const links = references.filter((r) => r.messageId === m.id);

  if (editing) {
    return (
      <div className="ms-auto w-full max-w-[85%] space-y-2">
        <textarea
          dir="auto"
          rows={4}
          autoFocus
          className={inputClass}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            {t.cancel}
          </Button>
          <Button
            size="sm"
            disabled={busy || !text.trim()}
            onClick={() => {
              onEdit(m.id, text);
              setEditing(false);
            }}
          >
            {t.save}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <UserMessage
      actions={
        <span className="flex flex-wrap items-center justify-end gap-1.5">
          {files.map((f) => (
            <span
              key={f.id}
              className={`rounded-lg border px-2 py-0.5 text-[11px] ${f.status === 'failed' ? 'border-red-500/25 bg-red-500/10 text-red-400' : 'border-line bg-surface text-ink-faint'}`}
              title={f.error ?? undefined}
            >
              📎 {f.name}
              {f.status === 'failed' ? ` — ${f.error}` : ''}
            </span>
          ))}
          {links.map((r) => (
            <span
              key={r.id}
              className={`max-w-[18rem] truncate rounded-lg border px-2 py-0.5 text-[11px] ${r.status === 'failed' ? 'border-amber-500/25 bg-amber-500/10 text-amber-300' : 'border-line bg-surface text-ink-faint'}`}
              title={r.error ?? r.url}
            >
              🔗{' '}
              {r.status === 'ok'
                ? `${t.linkOk}: ${r.title ?? r.url}`
                : r.status === 'failed'
                  ? `${t.linkFailed}: ${r.error}`
                  : t.linkPending}
            </span>
          ))}
          {m.editedAt && <span className="text-[11px] text-ink-faint">{t.edited}</span>}
          <button
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-ink-faint hover:bg-hover hover:text-ink-soft sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => setEditing(true)}
          >
            <PencilIcon /> {t.edit}
          </button>
        </span>
      }
    >
      {m.text || <span className="italic text-ink-faint">📎</span>}
    </UserMessage>
  );
}
