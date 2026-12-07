'use client';
import { useCallback, useEffect, useState } from 'react';
import type { BackendCheck } from '@go-ship/schemas';
import { backendApi, type BackendView, type StackId } from '@/lib/api-client/backend';
import { saveFile } from '@/lib/save-file';

type Busy = null | 'loading' | 'plan' | 'download';

/** Backend step: the last plan (no AI), planning (AI when stale), stack change and the ZIP download. */
export function useBackend(projectId: string) {
  const [view, setView] = useState<BackendView>({ contract: null, pack: null });
  const [checks, setChecks] = useState<BackendCheck[]>([]);
  const [busy, setBusy] = useState<Busy>('loading');
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (kind: Exclude<Busy, null>, fn: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    void run('loading', async () => {
      const [v, c] = await Promise.all([
        backendApi.latest(projectId),
        backendApi.checks(projectId),
      ]);
      setView(v);
      setChecks(c.checks);
    });
  }, [projectId, run]);

  return {
    ...view,
    checks,
    busy,
    error,
    plan: () => run('plan', async () => setView(await backendApi.plan(projectId))),
    /** C2-E: after a decision made a new revision, read it and its pack again (no AI). */
    refresh: async () => setView(await backendApi.latest(projectId)),
    /** Technical users: record another stack, then plan the backend again for it. */
    chooseStack: (stack: StackId) =>
      run('plan', async () => {
        await backendApi.chooseStack(projectId, stack);
        setView(await backendApi.plan(projectId));
      }),
    download: () =>
      run('download', async () => {
        const { blob, filename } = await backendApi.download(projectId);
        saveFile(blob, filename);
      }),
  };
}
