'use client';
import type { ProjectProgress } from '@go-ship/schemas';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { progressApi } from '@/lib/api-client/progress';

const EVENT = 'goship:progress';

/** Any screen calls this after an action that can move a step (accept stack, create prompt…). */
export const notifyProgress = () => window.dispatchEvent(new Event(EVENT));

/** Step statuses for the step bar and project home; refreshed on navigation and on notifyProgress(). */
export function useProgress(projectId: string) {
  const [progress, setProgress] = useState<ProjectProgress | null>(null);
  const path = usePathname();
  const search = useSearchParams();
  const load = useCallback(async () => {
    try {
      setProgress((await progressApi.get(projectId)).progress);
    } catch {
      /* the page itself shows errors */
    }
  }, [projectId]);
  useEffect(() => void load(), [load, path, search]);
  useEffect(() => {
    window.addEventListener(EVENT, load);
    return () => window.removeEventListener(EVENT, load);
  }, [load]);
  return { progress, setProgress, reload: load };
}
