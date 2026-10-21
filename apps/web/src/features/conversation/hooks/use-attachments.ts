'use client';
import type { Attachment } from '@go-ship/schemas';
import { useCallback, useState } from 'react';
import { uploadFile } from '@/lib/api-client/upload';

export interface PendingFile {
  localId: string;
  name: string;
  progress: number;
  status: 'uploading' | 'ready' | 'failed';
  attachment?: Attachment;
  error?: string;
}

/** Files picked in the composer: uploads immediately with progress; failed files never block sending (BR-10). */
export function useAttachments() {
  const [files, setFiles] = useState<PendingFile[]>([]);
  const patch = (localId: string, p: Partial<PendingFile>) =>
    setFiles((fs) => fs.map((f) => (f.localId === localId ? { ...f, ...p } : f)));

  const add = useCallback((list: FileList | File[]) => {
    for (const file of Array.from(list)) {
      const localId = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
      setFiles((fs) => [...fs, { localId, name: file.name, progress: 0, status: 'uploading' }]);
      uploadFile(file, (progress) => patch(localId, { progress })).then(
        (attachment) =>
          patch(localId, {
            status: attachment.status === 'failed' ? 'failed' : 'ready',
            attachment,
            ...(attachment.error ? { error: attachment.error } : {}),
            progress: 100,
          }),
        (e: Error) => patch(localId, { status: 'failed', error: e.message }),
      );
    }
  }, []);

  return {
    files,
    add,
    remove: (localId: string) => setFiles((fs) => fs.filter((f) => f.localId !== localId)),
    reset: () => setFiles([]),
    readyIds: files
      .filter((f) => f.status === 'ready' && f.attachment)
      .map((f) => f.attachment!.id),
    uploading: files.some((f) => f.status === 'uploading'),
  };
}
export type AttachmentsState = ReturnType<typeof useAttachments>;
