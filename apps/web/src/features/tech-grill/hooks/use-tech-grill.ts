'use client';
import type { Expertise, TechArea } from '@go-ship/schemas';
import { useCallback, useEffect, useState } from 'react';
import { techApi, type TechView } from '@/lib/api-client/tech';

type Busy = null | 'loading' | 'saving';

/** Tech step state: questions → recommended stack → confirm (design and prompt have their own screens). */
export function useTechGrill(projectId: string) {
  const [view, setView] = useState<TechView | null>(null);
  const [busy, setBusy] = useState<Busy>('loading');
  const [error, setError] = useState<{ message: string; retry: () => void } | null>(null);

  const run = useCallback(async (kind: Exclude<Busy, null>, fn: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError({ message: (e as Error).message, retry: () => setError(null) });
    } finally {
      setBusy(null);
    }
  }, []);

  const load = useCallback(
    () =>
      run('loading', async () => {
        setView(await techApi.state(projectId));
      }),
    [run, projectId],
  );
  useEffect(() => void load(), [load]);

  const act = (fn: () => Promise<TechView>) =>
    run('saving', async () => {
      setView(await fn());
    });

  return {
    view,
    busy,
    error,
    answer: (questionId: string, value: string, detail = '') =>
      act(() => techApi.answer(projectId, { questionId, value, detail })),
    skip: (questionId: string) => act(() => techApi.answer(projectId, { questionId, skip: true })),
    continueWithRecommendations: () => act(() => techApi.continue(projectId)),
    backToQuestions: () => act(() => techApi.reopen(projectId)),
    setDetail: (level: Expertise) => act(() => techApi.detail(projectId, level)),
    customize: (area: TechArea, choice: string) =>
      act(() => techApi.customize(projectId, area, choice)),
    accept: () => act(() => techApi.accept(projectId)),
  };
}
