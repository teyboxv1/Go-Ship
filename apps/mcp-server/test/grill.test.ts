import { createFakeAiClient, type AiClient } from '@go-ship/ai';
import { describe, expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine } from './client';

const NL = '\n';

describe('Grill Up v1.1 — critical discovery', () => {
  it('asks one question at a time, stable until answered, with topic coverage (FR-02/03)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A bakery website where customers order custom cakes.');
    const a = (await call('grill_round', { projectId: id })).data.round;
    const b = (await call('grill_round', { projectId: id })).data.round;
    expect(a.questions).toHaveLength(1);
    expect(b.questions.map((q: any) => q.id)).toEqual(a.questions.map((q: any) => q.id));
    expect(Object.keys(a.topics)).toEqual([
      'purpose',
      'targetUsers',
      'coreFeatures',
      'modules',
      'uiDirection',
    ]);
    expect(a.phase).toBe('critical');
  });

  it('reviews AI suggestions as keep-which: kept → confirmed, unticked → rejected (FR-04)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A portfolio site for a wedding photographer.');
    const { stopped } = await grillUntil(
      call,
      id,
      () => ({ accept: true }),
      (q) => q.kind === 'confirm-set',
    );
    expect(stopped.answerType).toBe('multi');
    const r = await call('grill_answer_round', {
      projectId: id,
      answers: [{ questionId: stopped.id, value: stopped.options[0] }],
    });
    expect(r.isError, r.text).toBe(false);
    const bp = (await call('get_blueprint', { projectId: id })).data.blueprint;
    const all = Object.values(bp).flatMap((v: any) => (Array.isArray(v) ? v : []));
    const [keep, ...drop] = stopped.optionItemIds;
    expect(all.find((i: any) => i.id === keep).status).toBe('confirmed');
    for (const d of drop) expect(all.find((i: any) => i.id === d).status).toBe('rejected');
  });

  it('generates modules + journey, confirms the structure, then shows Core Blueprint Ready (FR-07/08/11/12)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(
      call,
      'An app for my coffee shop: customers browse the menu, order for pickup and earn loyalty stars. The owner manages the menu in an admin page. Warm coffee colors.',
    );
    const { round, asked } = await grillUntil(call, id);
    expect(asked.map((q) => q.kind)).toContain('structure');
    expect(round).toMatchObject({ done: true, phase: 'ready', readiness: { ready: true } });
    const state = (await call('get_blueprint', { projectId: id })).data;
    expect(state.project.status).toBe('grilled'); // never redirected automatically
    expect(state.blueprint.modules.length).toBeGreaterThanOrEqual(1);
    expect(state.blueprint.modules.every((m: any) => m.status === 'confirmed')).toBe(true);
    expect(state.blueprint.journeys[0].steps.length).toBeGreaterThanOrEqual(2);
  });

  it('"not sure" on a topic question proposes a default the user must confirm (FR-05)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A recipe sharing site for home cooks.');
    const { stopped } = await grillUntil(
      call,
      id,
      () => ({ accept: true }),
      (q) => q.topic === 'uiDirection' && q.kind === 'bank',
    );
    const r = (
      await call('grill_answer_round', {
        projectId: id,
        answers: [{ questionId: stopped.id, skip: true }],
      })
    ).data;
    expect(r.round.topics.uiDirection.status).toBe('partial');
    expect(r.round.questions[0]).toMatchObject({ kind: 'confirm-set', topic: 'uiDirection' });
  });

  it('a contradiction marks its topic conflicting and must be resolved; conflicts cannot be skipped', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(
      call,
      'A private notes app with no login at all. Notes stay on the device.',
    );
    const { stopped } = await grillUntil(
      call,
      id,
      (q) =>
        q.id === 'topic-users' ? { value: 'Users sign in to their account' } : { accept: true },
      (q) => q.kind === 'challenge',
    );
    expect(stopped.text).toMatch(/no login/i);
    const state = (await call('grill_round', { projectId: id })).data.round;
    expect(state.topics.targetUsers.status).toBe('conflicting');
    expect(state.readiness.blockers).toContain('conflicts');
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

  it('editing a past answer replaces only the items it created (FR-14)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A tutoring marketplace.');
    const { stopped } = await grillUntil(
      call,
      id,
      () => ({ accept: true }),
      (q) => q.id === 'topic-users',
    );
    const r = await call('grill_answer_round', {
      projectId: id,
      answers: [{ questionId: stopped.id, value: `Students${NL}Tutors` }],
    });
    const edited = await call('grill_edit_answer', {
      projectId: id,
      answerId: r.data.answers[0].id,
      value: 'Students',
    });
    expect(edited.isError, edited.text).toBe(false);
    const users = (await call('get_blueprint', { projectId: id })).data.blueprint.targetUsers.map(
      (u: any) => u.text,
    );
    expect(users).toContain('Students');
    expect(users).not.toContain('Tutors');
  });

  it('never shows technical questions to non-technical users, including Explore More', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(
      call,
      'I want an app for my coffee shop with a menu and loyalty stars.',
    );
    await grillUntil(call, id);
    let round = (await call('grill_round', { projectId: id, deeper: true })).data.round;
    const asked: string[] = [];
    for (let i = 0; i < 25 && !round.done; i++) {
      asked.push(round.questions[0].id);
      round = (
        await call('grill_answer_round', {
          projectId: id,
          deeper: true,
          answers: [{ questionId: round.questions[0].id, accept: true }],
        })
      ).data.round;
    }
    expect(asked).not.toContain('nav-main-journey'); // journey is generated, not asked (BR-08)
    for (const tech of ['code-stack', 'code-structure', 'forms-validation', 'mock-backend'])
      expect(asked).not.toContain(tech);
  });
});

describe('Grill Up v1.1 — optional discovery, editing and progression', () => {
  it('Explore More Details is user-controlled and stays in the advanced phase (FR-13, BR-12)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A landing page for a yoga studio with class times.');
    const { round } = await grillUntil(call, id);
    expect(round.phase).toBe('ready');
    const more = (await call('grill_round', { projectId: id, deeper: true })).data.round;
    expect(more).toMatchObject({ done: false, phase: 'advanced' });
    const next = (
      await call('grill_answer_round', {
        projectId: id,
        deeper: true,
        answers: [{ questionId: more.questions[0].id, accept: true }],
      })
    ).data.round;
    expect(next.phase).toBe('advanced');
  });

  it('Blueprint edits are confirmed, drop questions they resolve and feed readiness (FR-10)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A portfolio site for a wedding photographer.');
    const { stopped } = await grillUntil(
      call,
      id,
      () => ({ accept: true }),
      (q) => q.kind === 'confirm-set',
    );
    const r = (
      await call('edit_blueprint', {
        projectId: id,
        patch: {
          update: stopped.optionItemIds.map((itemId: string) => ({ itemId, status: 'confirmed' })),
        },
      })
    ).data;
    expect(r.discardedQuestionIds).toEqual([stopped.id]);
    const after = (await call('grill_round', { projectId: id })).data.round;
    expect(after.questions[0]?.id).not.toBe(stopped.id);
  });

  it("edits modules and journey steps directly; the user's structure is kept", async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(
      call,
      'An online shop: browse products, cart, checkout, order history.',
    );
    await grillUntil(
      call,
      id,
      () => ({ accept: true }),
      (q) => q.kind === 'structure',
    );
    const bp = (await call('get_blueprint', { projectId: id })).data.blueprint;
    const j = bp.journeys[0];
    const r = await call('edit_blueprint', {
      projectId: id,
      structure: [
        { op: 'module.rename', moduleId: bp.modules[0].id, name: 'Shop' },
        { op: 'step.add', journeyId: j.id, label: 'Leave a review' },
        { op: 'step.move', journeyId: j.id, stepId: j.steps[0].id, delta: 1 },
      ],
    });
    expect(r.isError, r.text).toBe(false);
    const next = r.data.blueprint;
    expect(next.modules[0]).toMatchObject({ name: 'Shop', status: 'confirmed' });
    expect(next.journeys[0].status).toBe('confirmed');
    expect(next.journeys[0].steps.at(-1).label).toBe('Leave a review');
  });

  it('Continue to Tech Stack needs readiness or an explicit acknowledgement (BR-10/11)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A booking site for my barber shop.');
    await call('grill_round', { projectId: id });
    const blocked = await call('continue_to_tech_stack', { projectId: id });
    expect(blocked.text).toMatch(/Critical gaps remain/);
    const ok = await call('continue_to_tech_stack', { projectId: id, acknowledge: true });
    expect(ok.data.project.status).toBe('tech-stack');
    expect(ok.data.productBlueprint.preferredLanguage).toBe('en');
    expect(ok.data.productBlueprint.originalContext.messages[0]).toMatch(/barber/);
  });

  it('get_product_blueprint returns the Module 03 hand-off with topics and readiness', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, 'A landing page for a yoga studio with class times.');
    await grillUntil(call, id);
    const out = (await call('get_product_blueprint', { projectId: id })).data;
    for (const key of [
      'productOverview',
      'targetUsers',
      'coreFeatures',
      'modules',
      'userJourneys',
      'uiDirection',
      'functionalContext',
      'unresolved',
      'originalContext',
      'preferredLanguage',
    ])
      expect(out).toHaveProperty(key);
    expect(out.readiness.ready).toBe(true);
  });
});

describe('Grill Up storage', () => {
  it('two projects can be asked the same bank question (ids are unique per project)', async () => {
    const { call } = await connectTestClient();
    const ids = [
      await startAndRefine(call, 'A landing page for a yoga studio with class times.'),
      await startAndRefine(call, 'A landing page for a pilates studio with class times.'),
    ];
    for (const id of ids) {
      await grillUntil(call, id);
      const more = await call('grill_round', { projectId: id, deeper: true });
      expect(more.isError, more.text).toBe(false);
      expect(more.data.round.questions).toHaveLength(1);
    }
  });
});

describe('Grill Up with the AI interviewer', () => {
  it('asks the AI for one topic question at a time and records the topic', async () => {
    const fake = createFakeAiClient();
    const seen: Record<string, string>[] = [];
    const scripted: AiClient = {
      ...fake,
      canInterview: true,
      async grillRound(i) {
        seen.push(i.topics);
        const first = (['purpose', 'targetUsers', 'coreFeatures', 'uiDirection'] as const).find(
          (t) => i.topics[t] !== 'covered',
        );
        if (i.phase === 'advanced' || !first)
          return { questions: [], done: true, understanding: 'Coffee PWA.' };
        const mapsTo = (
          {
            purpose: 'goals',
            targetUsers: 'targetUsers',
            coreFeatures: 'coreFeatures',
            uiDirection: 'uiDirection',
          } as const
        )[first];
        return {
          done: false,
          understanding: '',
          questions: [
            {
              title: first,
              section: 'interactions-rules',
              text: `About ${first} for the coffee shop?`,
              whyAsking: 'It changes the screens.',
              answerType: 'single',
              options: ['A', 'B'],
              recommended: { value: `Answer for ${first}`, reason: 'Fits.' },
              mapsTo,
              topic: first,
            },
          ],
        };
      },
    };
    const { call, ctx } = await connectTestClient(scripted);
    const id = await startAndRefine(call, 'PWA for my coffee shop.');
    const { round, asked } = await grillUntil(call, id);
    expect(round.phase).toBe('ready');
    expect(seen.length).toBeGreaterThan(0);
    const aiAsked = asked.filter((q) => q.kind === 'ai');
    expect(aiAsked.every((q) => q.topic)).toBe(true);
    const topics = ctx.repos.answers
      .list(id)
      .filter((a) => a.kind === 'ai')
      .map((a) => a.topic);
    expect(topics.length).toBe(aiAsked.length);
    expect(topics.every(Boolean)).toBe(true);
  });
});
