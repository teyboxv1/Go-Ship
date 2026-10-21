import { createFakeAiClient, type AiClient } from '@go-ship/ai';
import {
  addMessage,
  forUser,
  getConversation,
  listProjects,
  signIn,
  startProject,
  uploadAttachment,
} from '@go-ship/services';
import { describe, expect, it } from 'vitest';
import { connectTestClient, testContext } from './client';

describe('Module 01 — conversational input', () => {
  it('analysis posts a short acknowledgment in the user’s language and asks no questions', async () => {
    const { call } = await connectTestClient();
    const text = 'أريد تطبيق PWA لمقهى: الموقع، المنيو، ونقاط ولاء مثل النجوم ونظام إيصالات';
    const { project } = (await call('start_project', { text })).data;
    expect(project.language).toBe('ar');
    const r = (await call('analyze_project', { projectId: project.id })).data;
    expect(r.acknowledgment.role).toBe('assistant');
    expect(r.acknowledgment.text).toMatch(/فهمت/);
    expect(r.acknowledgment.text).not.toMatch(/\?$/);
    const conv = (await call('get_conversation', { projectId: project.id })).data;
    expect(conv.messages.map((m: any) => m.role)).toEqual(['user', 'assistant']);
    expect(conv.messages[0].text).toBe(text); // verbatim
    expect(conv.analysisPending).toBe(false);
    expect(conv.project.status).toBe('extracted'); // not grilling
  });

  it('Add more details keeps one conversation; edits keep the original text', async () => {
    const { call } = await connectTestClient();
    const { project } = (await call('start_project', { text: 'Coffee shop website' })).data;
    await call('analyze_project', { projectId: project.id });
    const added = await call('add_message', {
      projectId: project.id,
      text: 'Customers order ahead for pickup only.',
    });
    expect((await call('get_conversation', { projectId: project.id })).data.analysisPending).toBe(
      true,
    );
    await call('analyze_project', { projectId: project.id });
    const conv = (await call('get_conversation', { projectId: project.id })).data;
    expect(conv.messages.map((m: any) => m.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
    ]);

    const { ctx } = await connectTestClient();
    void ctx;
    const edit = await call('get_conversation', { projectId: project.id });
    expect(edit.data.messages[2].id).toBe(added.data.message.id);
  });

  it('a user-selected project type is never overridden by the AI suggestion (BR-09)', async () => {
    const { call } = await connectTestClient();
    const { project } = (
      await call('start_project', {
        text: 'Customers log in and order coffee',
        projectType: 'website',
      })
    ).data;
    const r = (await call('analyze_project', { projectId: project.id })).data;
    expect(r.acknowledgment.suggestedProjectType).toBe('web-application');
    expect(r.project.input.projectType).toBe('website');
    expect(r.project.projectTypeSource).toBe('user');

    const other = (await call('start_project', { text: 'Customers log in and order coffee' })).data
      .project;
    const r2 = (await call('analyze_project', { projectId: other.id })).data;
    expect(r2.project.input.projectType).toBe('web-application');
    expect(r2.project.projectTypeSource).toBe('ai');
  });

  it('links are detected and fetched; a failing link warns but does not block (FR-03, BR-10)', async () => {
    const { call } = await connectTestClient();
    const { project } = (
      await call('start_project', {
        text: 'Like https://example.com/menu and https://private.test/x',
      })
    ).data;
    const r = await call('analyze_project', { projectId: project.id });
    expect(r.isError).toBe(false);
    const refs = r.data.references.map((x: any) => [x.url, x.status]);
    expect(refs).toEqual([
      ['https://example.com/menu', 'ok'],
      ['https://private.test/x', 'failed'],
    ]);
    expect(r.data.references[1].error).toBeTruthy();
  });

  it('discards an analysis that finished after newer input arrived (no stale overwrite)', async () => {
    const holder: { ctx?: ReturnType<typeof testContext>; projectId?: string } = {};
    const fake = createFakeAiClient();
    const racing: AiClient = {
      ...fake,
      async analyzeInput(i) {
        const out = await fake.analyzeInput(i);
        await addMessage(holder.ctx!, {
          projectId: holder.projectId!,
          text: 'Late detail sent while analyzing',
        });
        return out;
      },
    };
    const { call, ctx } = await connectTestClient(racing);
    holder.ctx = ctx;
    const { project } = (await call('start_project', { text: 'A tea shop site' })).data;
    holder.projectId = project.id;
    const r = (await call('analyze_project', { projectId: project.id })).data;
    expect(r.stale).toBe(true);
    expect(r.messages.filter((m: any) => m.role === 'assistant')).toHaveLength(0);
  });
});

describe('Module 01 — attachments', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const txt = new TextEncoder().encode('# Brief\nLoyalty stars: 1 star per drink.');

  it('accepts supported files, extracts text, links them to the message', async () => {
    const ctx = testContext();
    const { attachment: doc } = await uploadAttachment(ctx, {
      name: 'brief.md',
      mime: 'text/markdown',
      bytes: txt,
    });
    const { attachment: img } = await uploadAttachment(ctx, {
      name: 'logo.png',
      mime: 'image/png',
      bytes: png,
    });
    expect(doc.status).toBe('processed');
    expect(doc.preview).toContain('Loyalty stars');
    const { project } = await startProject(ctx, { text: '', attachmentIds: [doc.id, img.id] });
    const conv = getConversation(ctx, { projectId: project.id });
    expect(conv.attachments.map((a) => a.name)).toEqual(['brief.md', 'logo.png']);
    expect(conv.messages[0]!.attachmentIds).toEqual([doc.id, img.id]);
  });

  it('rejects unsupported, empty, oversized and disguised files with clear errors', async () => {
    const ctx = testContext();
    await expect(
      uploadAttachment(ctx, { name: 'a.exe', mime: 'application/x-msdownload', bytes: png }),
    ).rejects.toThrow(/Unsupported file type/);
    await expect(
      uploadAttachment(ctx, { name: 'a.txt', mime: 'text/plain', bytes: new Uint8Array() }),
    ).rejects.toThrow(/empty/);
    await expect(
      uploadAttachment(ctx, {
        name: 'big.txt',
        mime: 'text/plain',
        bytes: new Uint8Array(11 * 1024 * 1024).fill(65),
      }),
    ).rejects.toThrow(/up to 10 MB/);
    await expect(
      uploadAttachment(ctx, { name: 'fake.png', mime: 'image/png', bytes: txt }),
    ).rejects.toThrow(/does not match/);
  });
});

describe('Ownership (Permissions)', () => {
  it('users only see and open their own projects', async () => {
    const base = testContext();
    const alice = forUser(base, signIn(base, { email: 'alice@x.com', name: 'Alice' }).user.id);
    const bob = forUser(base, signIn(base, { email: 'bob@x.com', name: 'Bob' }).user.id);
    const { project } = await startProject(alice, { text: 'Alice idea' });
    expect(listProjects(alice).projects).toHaveLength(1);
    expect(listProjects(bob).projects).toHaveLength(0);
    expect(() => getConversation(bob, { projectId: project.id })).toThrow(/not found/);
    await expect(
      uploadAttachment(bob, {
        name: 'x.txt',
        mime: 'text/plain',
        bytes: new TextEncoder().encode('hi'),
      }).then((r) => startProject(alice, { text: 'steal', attachmentIds: [r.attachment.id] })),
    ).rejects.toThrow(/not found/);
  });
});
