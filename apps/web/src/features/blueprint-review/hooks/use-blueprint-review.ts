'use client';
import { BLUEPRINT_SECTIONS, type Blueprint, type ItemStatus } from '@go-ship/schemas';
import { useCallback, useEffect, useState } from 'react';
import { blueprintApi } from '@/lib/api-client/blueprint';

/** Stage 1 review: analyze the idea, confirm/reject AI guesses, then finalize. */
export function useBlueprintReview(
  projectId: string,
  hasBlueprint: boolean,
  onFinalized: () => void,
) {
  const [blueprint, setBlueprint] = useState<Blueprint | null>(null);
  const [busy, setBusy] = useState<'loading' | 'analyzing' | 'saving' | null>(
    hasBlueprint ? 'loading' : null,
  );
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (kind: 'loading' | 'analyzing' | 'saving', fn: () => Promise<void>) => {
      setBusy(kind);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  useEffect(() => {
    if (hasBlueprint)
      void run('loading', async () => setBlueprint((await blueprintApi.get(projectId)).blueprint));
  }, [hasBlueprint, projectId, run]);

  const analyze = () =>
    run('analyzing', async () => setBlueprint((await blueprintApi.extract(projectId)).blueprint));
  const setItemStatus = (itemId: string, status: ItemStatus) =>
    run('saving', async () => {
      const r = await blueprintApi.confirm(projectId, { patch: { update: [{ itemId, status }] } });
      setBlueprint(r.blueprint);
    });
  const finalize = () =>
    run('saving', async () => {
      await blueprintApi.confirm(projectId, { finalize: true });
      onFinalized();
    });

  const pending = blueprint
    ? BLUEPRINT_SECTIONS.filter((s) => s !== 'openQuestions')
        .flatMap((s) => blueprint[s])
        .filter((i) => i.source === 'inferred' && i.status === 'unconfirmed').length
    : 0;

  return { blueprint, busy, error, pending, analyze, setItemStatus, finalize };
}
