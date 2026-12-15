import {
  backendDecisions,
  ensureBackendContract,
  forUser,
  setSignUpRoles,
  signIn,
} from '@go-ship/services';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/*
 * Output quality F-01: the project owner decides which roles a new account of their app gets,
 * through the one service the web route and the MCP tool share. No AI call.
 */

async function setup() {
  const n = { spec: 0, draft: 0 };
  const { call, ctx } = await connectTestClient(counted(n));
  const id = await planned(call);
  const c = await ensureBackendContract(ctx, id);
  const { roles } = backendDecisions(ctx, { projectId: id });
  return { call, ctx, id, n, revision: c.revision, roles };
}

describe('set_sign_up_roles', () => {
  it('needs the explicit acknowledgement and the current revision, and adds a new revision', async () => {
    const { call, ctx, id, n, revision, roles } = await setup();
    const before = { ...n };
    const open = roles.filter((r) => r.signUp?.eligible).map((r) => r.role);
    expect(open.length).toBeGreaterThan(0);
    expect(roles.every((r) => !r.signUp?.given)).toBe(true);
    const input = { projectId: id, revision, roles: open.slice(0, 1), acknowledge: true };
    await expect(async () =>
      setSignUpRoles(ctx, { ...input, acknowledge: false }),
    ).rejects.toThrow();
    await expect(setSignUpRoles(ctx, { ...input, revision: revision + 5 })).rejects.toThrow(
      /Reload/,
    );
    await call('set_sign_up_roles', input);
    const after = backendDecisions(ctx, { projectId: id });
    expect(after.revision).toBe(revision + 1);
    expect(after.roles.find((r) => r.role === open[0])?.signUp?.given).toBe(true);
    expect(n).toEqual(before);
  });

  it('refuses a role that is not safe to give to everyone', async () => {
    const { ctx, id, revision, roles } = await setup();
    const unsafe = [...roles.filter((r) => !r.signUp?.eligible).map((r) => r.role), 'Root'];
    for (const role of unsafe)
      await expect(
        setSignUpRoles(ctx, { projectId: id, revision, roles: [role], acknowledge: true }),
        role,
      ).rejects.toThrow(/cannot give/);
  });

  it('another user cannot decide', async () => {
    const { ctx, id, revision } = await setup();
    const bob = forUser(ctx, signIn(ctx, { email: 'bob@x.com', name: 'Bob' }).user.id);
    await expect(
      setSignUpRoles(bob, { projectId: id, revision, roles: [], acknowledge: true }),
    ).rejects.toThrow(/not found/);
  });
});
