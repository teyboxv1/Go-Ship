import {
  backendDecisions,
  confirmBackendDecisions,
  ensureBackendContract,
  forUser,
  previewBackendDecisions,
  signIn,
  type ServiceContext,
} from '@go-ship/services';
import type { PermissionDecisionView } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/*
 * C2-E: permission decisions through the one service the web route and the MCP tools share.
 * Ownership is checked on the server; the client's revision and hashes must match the stored
 * contract; every decision is a new revision and earlier rows are never rewritten. No AI call.
 */

const ref = (d: PermissionDecisionView) => ({
  grant: d.grant,
  semantics: d.semantics,
  context: d.context,
});
const ACK = { acknowledgeBroad: true, acknowledgeRole: true };

/** Copies the local project (and its stored contract) to a project owned by a web user. */
function ownedBy(ctx: ServiceContext, id: string, ownerId: string): string {
  const p = ctx.repos.projects.get(id)!;
  const copy = `${id}-web`;
  ctx.repos.projects.insert({ ...p, id: copy, ownerId }, ctx.repos.projects.getRawIdea(id) ?? '');
  const row = ctx.repos.backendContracts.latestWithDraft(id)!;
  ctx.repos.backendContracts.insert(
    { ...row.contract, projectId: copy },
    { draft: row.draft, aiBasis: row.aiBasis },
  );
  return copy;
}

async function setup() {
  const n = { spec: 0, draft: 0 };
  const { call, ctx } = await connectTestClient(counted(n));
  const id = await planned(call);
  await ensureBackendContract(ctx, id);
  return { call, ctx, id, n };
}

describe('C2-E: confirm_backend_decisions', () => {
  it('the web owner decides; another user cannot read or decide', async () => {
    const { ctx, id } = await setup();
    const alice = signIn(ctx, { email: 'alice@x.com', name: 'Alice' }).user.id;
    const web = forUser(ctx, alice);
    const mine = ownedBy(ctx, id, alice);
    const bob = forUser(ctx, signIn(ctx, { email: 'bob@x.com', name: 'Bob' }).user.id);

    const view = backendDecisions(web, { projectId: mine });
    const d = view.decisions.find((x) => x.state === 'needs-decision')!;
    expect(d).toBeDefined();
    expect(() => backendDecisions(bob, { projectId: mine })).toThrow(/not found/);
    await expect(
      confirmBackendDecisions(bob, {
        projectId: mine,
        revision: view.revision,
        decisions: [{ ...ref(d), choice: 'confirm', ...ACK }],
      }),
    ).rejects.toThrow(/not found/);
    // A web user cannot reach a local (owner-less) project either.
    expect(() => backendDecisions(web, { projectId: id })).toThrow(/not found/);

    const before = structuredClone(ctx.repos.backendContracts.latest(mine));
    const out = await confirmBackendDecisions(web, {
      projectId: mine,
      revision: view.revision,
      decisions: [{ ...ref(d), choice: 'confirm', ...ACK }],
    });
    expect(out.changed).toBe(true);
    expect(out.revision).toBe(view.revision + 1);
    expect(out.records).toEqual([
      expect.objectContaining({ grant: d.grant, by: `user:${alice}`, channel: 'web' }),
    ]);
    expect(out.decisions.find((x) => x.grant === d.grant)?.state).toBe('confirmed');
    // The earlier revision is stored exactly as it was.
    expect(ctx.repos.backendContracts.before(mine, out.revision).at(-1)).toEqual(before);
  });

  it('rejects stale, tampered and duplicate submissions; repeats are no-ops', async () => {
    const { call, ctx, id, n } = await setup();
    const drafts = n.draft;
    const read = await call('backend_decisions', { projectId: id });
    expect(read.isError).toBe(false);
    const d = (read.data.decisions as PermissionDecisionView[]).find(
      (x) => x.state === 'needs-decision',
    )!;
    const submit = (revision: number, decisions: unknown[]) =>
      call('confirm_backend_decisions', { projectId: id, revision, decisions });
    const yes = { ...ref(d), choice: 'confirm', ...ACK };

    expect((await submit(read.data.revision + 1, [yes])).text).toMatch(/CONFLICT/);
    expect(
      (await submit(read.data.revision, [{ ...yes, semantics: '0'.repeat(16) }])).text,
    ).toMatch(/VALIDATION/);
    expect((await submit(read.data.revision, [{ ...yes, context: 'f'.repeat(16) }])).text).toMatch(
      /VALIDATION/,
    );
    expect((await submit(read.data.revision, [yes, yes])).text).toMatch(/VALIDATION/);
    // A client cannot send its own status or confirmation.
    expect(
      (await submit(read.data.revision, [{ ...yes, confirmed: true, choice: undefined }])).isError,
    ).toBe(true);

    const first = await submit(read.data.revision, [yes]);
    expect(first.isError).toBe(false);
    expect(first.data.records[0]).toMatchObject({
      by: 'local-owner:this-machine',
      channel: 'local',
    });
    // The same answer on the old revision is stale; on the new one it changes nothing.
    expect((await submit(read.data.revision, [yes])).text).toMatch(/CONFLICT/);
    const again = await submit(first.data.revision, [yes]);
    expect(again.data.changed).toBe(false);
    expect(again.data.revision).toBe(first.data.revision);

    // Web and MCP read the same view through the same service.
    const viaService = backendDecisions(ctx, { projectId: id });
    const viaMcp = (await call('backend_decisions', { projectId: id })).data;
    expect(viaMcp).toEqual(JSON.parse(JSON.stringify(viaService)));
    expect(n.draft).toBe(drafts); // no AI call
  });

  it('revoking keeps the decision history and holds what the permission had unlocked', async () => {
    const { call, id } = await setup();
    const read = (await call('backend_decisions', { projectId: id })).data;
    const d = (read.decisions as PermissionDecisionView[]).find(
      (x) => x.state === 'needs-decision' && x.operations.some((o) => o.state !== 'held'),
    )!;
    const on = (
      await call('confirm_backend_decisions', {
        projectId: id,
        revision: read.revision,
        decisions: [{ ...ref(d), choice: 'confirm', ...ACK }],
      })
    ).data;
    const d2 = (on.decisions as PermissionDecisionView[]).find((x) => x.grant === d.grant)!;
    const off = (
      await call('confirm_backend_decisions', {
        projectId: id,
        revision: on.revision,
        decisions: [{ ...ref(d2), choice: 'revoke' }],
      })
    ).data;
    expect(off.decisions.find((x: PermissionDecisionView) => x.grant === d.grant).state).toBe(
      'needs-decision',
    );
    const granted = (on.operations as { operation: string; access: string }[])
      .filter((o) => o.access === 'granted')
      .map((o) => o.operation);
    expect(granted.length).toBeGreaterThan(0);
    for (const op of granted)
      expect(
        (off.operations as { operation: string; access: string }[]).find((o) => o.operation === op)
          ?.access,
      ).toBe('held');
  });

  it('preview_backend_decisions equals the service and the saved result, and stores nothing', async () => {
    const { call, ctx, id, n } = await setup();
    const drafts = n.draft;
    const read = (await call('backend_decisions', { projectId: id })).data;
    const d = (read.decisions as PermissionDecisionView[]).find(
      (x) => x.state === 'needs-decision' && x.operations.some((o) => o.state !== 'held'),
    )!;
    const input = {
      projectId: id,
      revision: read.revision,
      decisions: [{ ...ref(d), choice: 'confirm', ...ACK }],
    };
    const before = structuredClone(ctx.repos.backendContracts.latest(id));
    const viaMcp = await call('preview_backend_decisions', input);
    expect(viaMcp.isError).toBe(false);
    expect(viaMcp.data).toEqual(JSON.parse(JSON.stringify(previewBackendDecisions(ctx, input))));
    expect(viaMcp.data.changes.length).toBeGreaterThan(0);
    // The view's Allow impact is the same preview.
    expect(d.impact?.confirm).toEqual(viaMcp.data.changes);
    // Nothing was stored, and no AI call was made.
    expect(ctx.repos.backendContracts.latest(id)).toEqual(before);
    expect(n.draft).toBe(drafts);
    // A stale revision is refused like saving.
    expect(
      (await call('preview_backend_decisions', { ...input, revision: read.revision + 1 })).text,
    ).toMatch(/CONFLICT/);
    // Saving changes exactly what the preview listed.
    const saved = (await call('confirm_backend_decisions', input)).data;
    for (const ch of viaMcp.data.changes as { operation: string; after: string }[])
      expect(
        (saved.decisions as PermissionDecisionView[])
          .flatMap((x) => x.operations)
          .find((o) => o.operation === ch.operation)?.state,
      ).toBe(ch.after);
  });
});
