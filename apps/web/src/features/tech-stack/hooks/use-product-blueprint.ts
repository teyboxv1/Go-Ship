'use client';
import { useEffect, useState } from 'react';
import { blueprintApi } from '@/lib/api-client/blueprint';
import type { ProductBlueprint } from '@/lib/api-client/types';

/** Loads the structured Product Blueprint handed from Grill Up to Tech Stack. */
export function useProductBlueprint(projectId: string) {
  const [data, setData] = useState<ProductBlueprint | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    blueprintApi.product(projectId).then(setData, (e: Error) => setError(e.message));
  }, [projectId]);
  return { data, error };
}
