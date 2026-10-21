'use client';
import { ATTACHMENT_EXTENSIONS, type UserProjectType } from '@go-ship/schemas';
import { useRef } from 'react';
import { PlusIcon } from '@/components/ui/icons';
import { PromptBox, toolbarIconClass } from '@/components/ui/prompt-box';
import { useI18n } from '@/lib/i18n/language-provider';
import type { AttachmentsState } from '../hooks/use-attachments';
import { AttachmentChips } from './attachment-chips';
import { TypeToggle } from './type-toggle';

export interface InputComposerProps {
  text: string;
  onText: (v: string) => void;
  onSend: () => void;
  sending: boolean;
  attachments: AttachmentsState;
  projectType: UserProjectType | null;
  suggestedType?: UserProjectType | null;
  onType: (v: UserProjectType) => void;
  placeholder: string;
  autoFocus?: boolean;
  focusKey?: number;
}

const ACCEPT = ATTACHMENT_EXTENSIONS.map((e) => `.${e}`).join(',');

/** Module 01 composer: text + attachments (+) + Website/Web Application + send. */
export function InputComposer(p: InputComposerProps) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const hasContent = p.text.trim().length > 0 || p.attachments.readyIds.length > 0;
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length) p.attachments.add(e.dataTransfer.files);
      }}
    >
      <PromptBox
        id="idea-input"
        label={p.placeholder}
        value={p.text}
        placeholder={p.placeholder}
        canSubmit={hasContent && !p.sending && !p.attachments.uploading}
        submitting={p.sending}
        sendLabel={t.send}
        autoFocus={p.autoFocus}
        focusKey={p.focusKey}
        onChange={p.onText}
        onSubmit={p.onSend}
        toolbar={
          <>
            <button
              type="button"
              className={`${toolbarIconClass} w-8 px-0`}
              aria-label={t.attach}
              title={t.attach}
              onClick={() => fileRef.current?.click()}
            >
              <PlusIcon />
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) p.attachments.add(e.target.files);
                e.target.value = '';
              }}
            />
            <TypeToggle
              value={p.projectType}
              suggested={p.suggestedType ?? null}
              onChange={p.onType}
            />
          </>
        }
        footer={<AttachmentChips files={p.attachments.files} onRemove={p.attachments.remove} />}
      />
    </div>
  );
}
