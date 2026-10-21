import { describe, expect, it } from 'vitest';
import { connectTestClient } from './client';

type Call = Awaited<ReturnType<typeof connectTestClient>>['call'];

async function startGrill(call: Call, ideaText: string) {
  const { project } = (
    await call('create_project', {
      name: 'Notes',
      ideaText,
      projectType: 'web-app',
      expertise: 'semi-technical',
    })
  ).data;
  await call('extract_blueprint', { projectId: project.id });
  await call('confirm_blueprint', { projectId: project.id, finalize: true });
  return project.id as string;
}

/** Answers questions until `stop` matches, accepting recommendations. */
async function answerUntil(call: Call, projectId: string, stop: (q: any) => boolean) {
  let { question } = (await call('grill_next_question', { projectId })).data;
  while (question && !stop(question)) {
    const r = await call('grill_answer', {
      projectId,
      questionId: question.id,
      value: question.recommended.value,
    });
    expect(r.isError, r.text).toBe(false);
    question = r.data.nextQuestion;
  }
  return question;
}

describe('Grill Up (Stage 2) via MCP', () => {
  it('asks to confirm AI assumptions first; "No" rejects the item', async () => {
    const { call } = await connectTestClient();
    const id = await startGrill(
      call,
      'A notes app for students to organise lecture notes by course.',
    );
    const { question } = (await call('grill_next_question', { projectId: id })).data;
    expect(question.kind).toBe('confirm');
    const r = await call('grill_answer', { projectId: id, questionId: question.id, value: 'No' });
    expect(r.data.diff.updated).toEqual([question.itemId]);
    const bp = (await call('get_blueprint', { projectId: id })).data.blueprint;
    const all = Object.values(bp).filter(Array.isArray).flat() as any[];
    expect(all.find((i) => i.id === question.itemId).status).toBe('rejected');
  });

  it('detects a contradiction, asks to resolve it next, and cannot skip it', async () => {
    const { call } = await connectTestClient();
    const id = await startGrill(
      call,
      'A private notes app with no login at all. Notes are stored on the device only.',
    );
    // A recommended answer that mentions sign-up/login conflicts with "no login".
    const challenge = await answerUntil(call, id, (q) => q.kind === 'challenge');
    expect(challenge.text).toMatch(/no login/i);
    const answers = (await call('get_blueprint', { projectId: id })).data.answers;
    expect(answers.at(-1).value).toMatch(/sign[- ]?up|login/i); // raised right after the conflicting answer
    expect(
      (await call('grill_answer', { projectId: id, questionId: challenge.id, skip: true })).text,
    ).toMatch(/VALIDATION/);
    const resolved = await call('grill_answer', {
      projectId: id,
      questionId: challenge.id,
      value: 'No login — keep device-only',
    });
    expect(resolved.isError).toBe(false);
    const bp = (await call('get_blueprint', { projectId: id })).data.blueprint;
    expect(bp.constraints.map((c: any) => c.text)).toContain(
      'Resolved: No login — keep device-only',
    );
  });

  it('edits a past answer: replaces the items it created and flags dependent answers', async () => {
    const { call } = await connectTestClient();
    const id = await startGrill(
      call,
      'A recipe sharing site where home cooks post recipes and others can save them.',
    );
    const q = await answerUntil(call, id, (q) => q.id === 'pages-list');
    const first = await call('grill_answer', {
      projectId: id,
      questionId: q.id,
      value: 'Home, Recipe, Profile',
    });
    expect(first.data.diff.added).toHaveLength(3);
    const edited = await call('grill_edit_answer', {
      projectId: id,
      answerId: first.data.answer.id,
      value: 'Home, Recipe',
    });
    expect(edited.isError, edited.text).toBe(false);
    expect(edited.data.diff.removed).toHaveLength(3);
    const pages = (await call('get_blueprint', { projectId: id })).data.blueprint.pages.map(
      (p: any) => p.text,
    );
    expect(pages).toContain('Recipe');
    expect(pages).not.toContain('Profile');

    // forms-validation depends on forms-list
    const f = await answerUntil(call, id, (q) => q.id === 'forms-list');
    const formsAnswer = await call('grill_answer', {
      projectId: id,
      questionId: f.id,
      value: 'Recipe form',
    });
    await answerUntil(call, id, (q) => q.id === 'forms-validation').then((v) =>
      call('grill_answer', { projectId: id, questionId: v.id, value: 'On submit only' }),
    );
    const e2 = await call('grill_edit_answer', {
      projectId: id,
      answerId: formsAnswer.data.answer.id,
      value: 'Recipe form, Contact form',
    });
    expect(e2.data.reviewQuestionIds).toEqual(['forms-validation']);
  });

  it('asks follow-ups for open questions after coverage, then finishes; deeper=true continues', async () => {
    const { call } = await connectTestClient();
    const id = await startGrill(
      call,
      'A simple portfolio web app for photographers to show galleries to clients.',
    );
    const followup = await answerUntil(call, id, (q) => q.kind === 'followup');
    expect(followup).toBeTruthy();
    const done = await answerUntil(call, id, () => false);
    expect(done).toBeNull();
    const deeper = (await call('grill_next_question', { projectId: id, deeper: true })).data
      .question;
    expect(deeper?.kind).toBe('bank');
  });
});
