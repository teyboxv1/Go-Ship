'use client';
import type { BuildCheck } from '@go-ship/schemas';
import { useEffect, useState } from 'react';
import { buildChecksApi } from '@/lib/api-client/build-checks';

/** Build-check history (checks run from the MCP server show up here). */
export function useBuildChecks(projectId: string) {
  const [checks, setChecks] = useState<BuildCheck[]>([]);
  const [lastPassed, setLastPassed] = useState(0);
  useEffect(() => {
    buildChecksApi.list(projectId).then(
      (r) => {
        setChecks(r.checks);
        setLastPassed(r.lastPassedPhase);
      },
      () => {},
    );
  }, [projectId]);
  return { checks, lastPassed, latest: checks.at(-1) ?? null };
}
