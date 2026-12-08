import { backendContractBasis, ensureBackendContract } from '@go-ship/services';
import type { BackendContract } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/*
 * C2-C revocation history in the service: it is read from every stored revision (server-written
 * rows, never updated), not from the latest row's own list. A later row with the list and the
 * findings stripped (a reset attempt) still cannot give the operation back to C0 containment.
 * No AI call; no stored row is rewritten.
 */

describe('C2-C: grant-activation history from the stored revisions', () => {
  it('an operation activated in an earlier revision stays held after an upgrade', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    const id = await planned(call);
    const current = await ensureBackendContract(ctx, id);
    const op = current.operations.find(
      (o) => !current.validation.some((f) => f.subject === o.id && f.status === 'failed'),
    )!.id;
    // An earlier revision decided by confirmed grants (stored evidence).
    const activated: BackendContract = {
      ...current,
      revision: current.revision + 1,
      grantActivated: [op],
      validation: [
        ...current.validation,
        { pass: 4, code: 'grant-enforced', status: 'ok', message: 'x', subject: op },
      ],
    };
    ctx.repos.backendContracts.insert(activated);
    // A later row from an older compiler with the history stripped: it must be upgraded.
    const reset: BackendContract = {
      ...current,
      revision: current.revision + 2,
      compilerVersion: 'b5.4',
      basis: await backendContractBasis(ctx, id, 'b5.4'),
      validation: [],
    };
    delete reset.grantActivated;
    ctx.repos.backendContracts.insert(reset);
    const rows = structuredClone([activated, reset]);
    const drafts = n.draft;

    const got = await ensureBackendContract(ctx, id);
    expect(n.draft).toBe(drafts); // zero AI calls
    expect(got.revision).toBe(reset.revision + 1);
    expect(got.grantActivated).toEqual([op]);
    expect(got.validation).toContainEqual(
      expect.objectContaining({ code: 'grant-revoked', status: 'failed', subject: op }),
    );
    // Its C0 policies are gone: the operation is held, not contained.
    expect(got.operations.some((o) => o.id === op)).toBe(true);
    // The stored rows are as they were written.
    expect(ctx.repos.backendContracts.before(id, got.revision).slice(-2)).toEqual(rows);
  });
});
