'use client';
import type { FollowUp, GeneratedPrompt, ProjectProgress } from '@go-ship/schemas';
import { useCallback, useEffect, useState } from 'react';
import { notifyProgress } from '@/features/project-steps';
import { progressApi } from '@/lib/api-client/progress';
import { techApi, type FollowUpChoice, type ProjectFile } from '@/lib/api-client/tech';
import { saveFile } from '@/lib/save-file';

type Busy = null | 'loading' | 'prompt' | 'files' | 'followup' | 'mark' | 'download';

/** Prompt screen: the saved prompt (or create it), phases ticked as done, files, follow-ups. */
export function usePromptScreen(projectId: string) {
  const [progress, setProgress] = useState<ProjectProgress | null>(null);
  const [prompt, setPrompt] = useState<GeneratedPrompt | null>(null);
  const [files, setFiles] = useState<ProjectFile[] | null>(null);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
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
      const [p, saved] = await Promise.all([
        progressApi.get(projectId),
        progressApi.latestPrompt(projectId),
      ]);
      setProgress(p.progress);
      setPrompt(saved.prompt);
      if (saved.prompt) setFollowUps((await techApi.followUps(projectId)).followUps);
    });
  }, [projectId, run]);

  const techConfirmed = progress?.steps.find((s) => s.id === 'tech')?.status === 'done';

  return {
    progress,
    prompt,
    files,
    followUps,
    busy,
    error,
    techConfirmed,
    generate: () =>
      run('prompt', async () => {
        setPrompt((await techApi.prompt(projectId)).prompt);
        setFiles(null);
        setProgress((await progressApi.get(projectId)).progress);
        notifyProgress();
      }),
    markPhase: (phase: number, done: boolean) => {
      // Tick at once; the server answer replaces it.
      setProgress((p) =>
        p
          ? {
              ...p,
              phases: {
                ...p.phases,
                done: done
                  ? [...new Set([...p.phases.done, phase])].sort((a, b) => a - b)
                  : p.phases.done.filter((n) => n !== phase),
              },
            }
          : p,
      );
      return run('mark', async () => {
        setProgress((await progressApi.markPhase(projectId, phase, done)).progress);
        notifyProgress();
      });
    },
    /** Every prompt in one ZIP (no phase) or one phase as a .md file. */
    download: (phase?: number) =>
      run('download', async () => {
        const { blob, filename } = await progressApi.downloadPrompts(projectId, phase);
        saveFile(blob, filename);
      }),
    loadFiles: () =>
      run('files', async () => {
        setFiles((await techApi.files(projectId)).files);
      }),
    writeFollowUp: (feedback: string, kind: FollowUpChoice) =>
      run('followup', async () => {
        const { followUp } = await techApi.followUp(projectId, { feedback, kind });
        setFollowUps((all) => [...all, followUp]);
      }),
  };
}
