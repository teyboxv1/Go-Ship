'use client';
import type { DesignOption, DesignSystem } from '@go-ship/schemas';
import { useCallback, useEffect, useState } from 'react';
import { designApi, type DesignOverrides } from '@/lib/api-client/design';

/** Design Direction state: load the three options, choose one, tweak it. */
export function useDesignDirection(projectId: string, onChanged?: () => void) {
  const [options, setOptions] = useState<DesignOption[]>([]);
  const [current, setCurrent] = useState<DesignSystem | null>(null);
  const [busy, setBusy] = useState<null | 'loading' | 'saving'>('loading');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy('loading');
    setError(null);
    try {
      const r = await designApi.options(projectId);
      setOptions(r.options);
      setCurrent(r.current);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }, [projectId]);
  useEffect(() => void load(), [load]);

  const choose = async (optionId: string, overrides: DesignOverrides = {}) => {
    setBusy('saving');
    setError(null);
    try {
      setCurrent((await designApi.choose(projectId, optionId, overrides)).design);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return { options, current, busy, error, retry: load, choose };
}
