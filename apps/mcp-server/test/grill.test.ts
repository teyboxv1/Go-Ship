import { createFakeAiClient, type AiClient } from '@go-ship/ai';
import { describe, expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine } from './client';

describe('Grill Up rounds (grill-me)', () => {
  it('first round confirms the AI’s assumptions; "yes" accepts, skip moves it to open questions', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(
      call,
      'A notes app for students to organise lecture notes by course.',
    );
    const { round } = (await call('grill_round', { projectId: id })).data;
    expect(round.number).toBe(1);
    expect(round.questions.every((q: any) => q.kind === 'confirm')).toBe(true);
    const r = await call('grill_answer_round', {
      projectId: id,
      answers: round.questions.map((q: any) => ({ questionId: q.id, accept: true })),
    });
    expect(r.data.diff.updated.length).toBe(round.questions.length);
    expect(r.data.round.number).toBe(2);
  });

  it('a round is stable until answered (refresh returns the same questions)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A bakery website where customers order custom cakes.');
    const a = (await call('grill_round', { projectId: id })).data.round;
    const b = (await call('grill_round', { projectId: id })).data.round;
    expect(b.questions.map((q: any) => q.id)).toEqual(a.questions.map((q: any) => q.id));
  });

  it('partial answers: unanswered questions stay in the frontier', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A portfolio site for a wedding photographer.');
    await grillUntil(
      call,
      id,
      () => ({ accept: true }),
      (q) => q.kind === 'bank',
    );
    const { round } = (await call('grill_round', { projectId: id })).data;
    expect(round.questions.length).toBeGreaterThan(1);
    const [first, ...rest] = round.questions;
    const r = (
      await call('grill_answer_round', {
        projectId: id,
        answers: [{ questionId: first.id, accept: true }],
      })
    ).data;
    expect(r.round.questions.map((q: any) => q.id)).toEqual(rest.map((q: any) => q.id));
  });

  it('never shows technical questions to non-technical users (offline bank)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(
      call,
      'I want an app for my coffee shop with a menu and loyalty stars.',
    );
    const { asked, round } = await grillUntil(call, id);
    expect(round.done).toBe(true);
    const ids = asked.map((q) => q.id);
    for (const tech of ['code-stack', 'code-structure', 'forms-validation', 'mock-backend'])
      expect(ids).not.toContain(tech);
  });

  it('detects a contradiction and raises it as the next round; conflicts cannot be skipped', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(
      call,
      'A private notes app with no login at all. Notes stay on the device.',
    );
    const { stopped } = await grillUntil(
      call,
      id,
      (q) =>
        q.id === 'rules-core-actions'
          ? { value: 'Users sign in to their account to sync notes' }
          : { accept: true },
      (q) => q.kind === 'challenge',
    );
    expect(stopped?.text).toMatch(/no login/i);
    const skip = await call('grill_answer_round', {
      projectId: id,
      answers: [{ questionId: stopped.id, skip: true }],
    });
    expect(skip.text).toMatch(/VALIDATION/);
    const ok = await call('grill_answer_round', {
      projectId: id,
      answers: [{ questionId: stopped.id, value: 'No login — device only' }],
    });
    expect(ok.isError).toBe(false);
  });

  it('editing a past answer replaces the items it created', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A recipe sharing site for home cooks.');
    const { stopped } = await grillUntil(
      call,
      id,
      () => ({ accept: true }),
      (q) => q.id === 'lp-sections' || q.id === 'pages-list',
    );
    const r = await call('grill_answer_round', {
      projectId: id,
      answers: [{ questionId: stopped.id, value: 'Home, Recipe, Profile' }],
    });
    const ans = r.data.answers[0];
    const edited = await call('grill_edit_answer', {
      projectId: id,
      answerId: ans.id,
      value: 'Home, Recipe',
    });
    expect(edited.isError, edited.text).toBe(false);
    const pages = (await call('get_blueprint', { projectId: id })).data.blueprint.pages.map(
      (p: any) => p.text,
    );
    expect(pages).toContain('Recipe');
    expect(pages).not.toContain('Profile');
  });

  it('finishes with a shared-understanding summary; deeper=true asks more', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A landing page for a yoga studio with class times.');
    const { round } = await grillUntil(call, id);
    expect(round.done).toBe(true);
    expect(round.understanding).toBeTruthy();
    expect((await call('get_blueprint', { projectId: id })).data.project.status).toBe('grilled');
    const more = (await call('grill_round', { projectId: id, deeper: true })).data.round;
    expect(more.done).toBe(false);
  });
});

describe('Grill Up with the AI interviewer', () => {
  it('uses AI-generated, project-specific questions (in rounds) and records their answers', async () => {
    const fake = createFakeAiClient();
    let calls = 0;
    const scripted: AiClient = {
      ...fake,
      canInterview: true,
      async grillRound() {
        calls++;
        if (calls > 2)
          return {
            questions: [],
            done: true,
            understanding: 'Coffee PWA with pickup ordering and stars.',
          };
        return {
          done: false,
          understanding: '',
          questions: [
            {
              title: 'Pickup only',
              section: 'interactions-rules',
              text: 'Orders are pickup only, no delivery — right?',
              whyAsking: 'Changes checkout.',
              answerType: 'yes_no',
              options: [],
              recommended: { value: 'Yes, pickup only', reason: 'You said so.' },
              mapsTo: 'constraints',
            },
            {
              title: 'Stars',
              section: 'mock-data',
              text: 'Customers earn 1 star per drink?',
              whyAsking: 'Loyalty rules.',
              answerType: 'yes_no',
              options: [],
              recommended: { value: '1 star per drink', reason: 'Simple.' },
              mapsTo: 'coreFeatures',
            },
          ],
        };
      },
    };
    const { call } = await connectTestClient(scripted);
    const id = await startAndRefine(
      call,
      'PWA for my coffee shop: menu, location, loyalty stars, receipts.',
    );
    const { round, asked } = await grillUntil(call, id);
    expect(round.done).toBe(true);
    expect(round.understanding).toMatch(/pickup/);
    expect(asked.filter((q) => q.kind === 'ai').map((q) => q.title)).toEqual([
      'Pickup only',
      'Stars',
      'Pickup only',
      'Stars',
    ]);
    expect(calls).toBe(3);
    const bp = (await call('get_blueprint', { projectId: id })).data.blueprint;
    expect(bp.constraints.map((c: any) => c.text)).toContain('Yes, pickup only');
  });
});
