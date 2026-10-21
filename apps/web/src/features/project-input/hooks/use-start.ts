'use client';
import type { UserProjectType } from '@go-ship/schemas';
import { useCallback, useState } from 'react';
import { useAttachments } from '@/features/conversation';
import { projectsApi } from '@/lib/api-client/projects';
import { useDraft } from './use-draft';

/** First message of a new project. Text draft is autosaved; nothing is lost on refresh (FR-11). */
export function useStart(onStarted: (projectId: string) => void) {
  const [text, setText] = useState('');
  const [projectType, setProjectType] = useState<UserProjectType | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attachments = useAttachments();
  const clearDraft = useDraft(
    'go-ship:start-draft',
    text,
    useCallback((v: string) => setText(v), []),
  );

  async function send() {
    if (sending) return; // no duplicate submissions
    setSending(true);
    setError(null);
    try {
      const { project } = await projectsApi.start({
        text,
        attachmentIds: attachments.readyIds,
        ...(projectType ? { projectType } : {}),
      });
      clearDraft();
      onStarted(project.id);
    } catch (e) {
      setError((e as Error).message);
      setSending(false);
    }
  }

  return { text, setText, projectType, setProjectType, attachments, sending, error, send };
}
