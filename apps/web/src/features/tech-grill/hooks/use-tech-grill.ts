'use client';
import type { Expertise, FollowUp, GeneratedPrompt, TechArea } from '@go-ship/schemas';
import { useCallback, useEffect, useState } from 'react';
import {
  techApi,
  type FollowUpChoice,
  type ProjectFile,
  type TechView,
} from '@/lib/api-client/tech';

type Busy = null | 'loading' | 'saving' | 'prompt' | 'followup';

/** Tech Grill screen state: questions → recommended stack → confirm → prompt, files, follow-ups. */
export function useTechGrill(projectId: string) {
  const [view, setView] = useState<TechView | null>(null);
  const [prompt, setPrompt] = useState<GeneratedPrompt | null>(null);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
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
        const v = await techApi.state(projectId);
        setView(v);
        if (v.phase === 'confirmed') setFollowUps((await techApi.followUps(projectId)).followUps);
      }),
    [run, projectId],
  );
  useEffect(() => void load(), [load]);

  const act = (fn: () => Promise<TechView>) =>
    run('saving', async () => {
      setView(await fn());
      setPrompt(null); // any change makes an old prompt stale
      setFiles([]);
    });

  return {
    view,
    prompt,
    files,
    followUps,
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
    generatePrompt: () =>
      run('prompt', async () => {
        const [p, f] = await Promise.all([techApi.prompt(projectId), techApi.files(projectId)]);
        setPrompt(p.prompt);
        setFiles(f.files);
      }),
    /** The design changed: an already generated prompt no longer matches it. */
    clearPrompt: () => {
      setPrompt(null);
      setFiles([]);
    },
    writeFollowUp: (feedback: string, kind: FollowUpChoice) =>
      run('followup', async () => {
        const { followUp } = await techApi.followUp(projectId, { feedback, kind });
        setFollowUps((all) => [...all, followUp]);
      }),
  };
}
