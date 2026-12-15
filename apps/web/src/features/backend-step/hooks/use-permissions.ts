'use client';
import { useCallback, useEffect, useState } from 'react';
import type { BackendDecisionsView, PermissionDecisionInput } from '@go-ship/schemas';
import { backendApi } from '@/lib/api-client/backend';
import { ApiError } from '@/lib/api-client/http';
import type { OperationChange } from '../components/permissions-card';

/**
 * C2-E permission review: loads the decisions of the current revision and submits the person's
 * answers with the revision they saw. The server checks everything; a stale page gets CONFLICT.
 */
export function usePermissions(
  projectId: string,
  revision: number | null,
  onChanged: () => Promise<void>,
) {
  const [view, setView] = useState<BackendDecisionsView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [changes, setChanges] = useState<OperationChange[]>([]);

  const load = useCallback(async () => {
    try {
      setView(await backendApi.decisions(projectId));
    } catch (e) {
      setError({ code: e instanceof ApiError ? e.code : 'NETWORK', message: (e as Error).message });
    }
  }, [projectId]);

  useEffect(() => {
    if (revision !== null) void load();
  }, [revision, load]);

  const submit = async (decisions: PermissionDecisionInput[]) => {
    if (!view) return;
    setBusy(true);
    setError(null);
    try {
      const r = await backendApi.decide(projectId, view.revision, decisions);
      setView(r);
      setChanges(
        r.operations
          .map((o) => ({
            operation: o.operation,
            before: r.before.find((b) => b.operation === o.operation)?.access ?? o.access,
            after: o.access,
          }))
          .filter((c) => c.before !== c.after),
      );
      if (r.changed) await onChanged();
    } catch (e) {
      setError({ code: e instanceof ApiError ? e.code : 'NETWORK', message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  /** The owner's registration decision: the roles every new account gets. */
  const setSignUp = async (roles: string[]) => {
    if (!view) return;
    setBusy(true);
    setError(null);
    try {
      const r = await backendApi.setSignUpRoles(projectId, view.revision, roles);
      setView(r);
      setChanges([]);
      if (r.changed) await onChanged();
    } catch (e) {
      setError({ code: e instanceof ApiError ? e.code : 'NETWORK', message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  /** C2 remediation: what decisions would change, from the server (null when not possible). */
  const preview = useCallback(
    async (decisions: PermissionDecisionInput[]) => {
      if (!view) return null;
      try {
        return (await backendApi.previewDecisions(projectId, view.revision, decisions)).changes;
      } catch {
        return null;
      }
    },
    [projectId, view],
  );

  return { view, busy, error, changes, submit, setSignUp, preview, reload: load };
}
