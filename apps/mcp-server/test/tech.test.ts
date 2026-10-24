import { createFakeAiClient, type AiClient } from '@go-ship/ai';
import { describe, expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine, type Call } from './client';

const COFFEE =
  'An app for my coffee shop. Customers browse the menu, order for pickup and earn loyalty stars with an account. Show our location on a map. Pay at the counter only, no payment in the app.';

/** Module 01 → 02 → "Continue to Tech Stack". */
async function toTech(call: Call, text = COFFEE) {
  const id = await startAndRefine(call, text);
  await grillUntil(call, id);
  const moved = await call('continue_to_tech_stack', { projectId: id });
  if (moved.isError) throw new Error(moved.text);
  return id;
}

const answer = (call: Call, projectId: string, questionId: string, value: string, extra = {}) =>
  call('tech_answer', { projectId, questionId, value, ...extra });

async function mandatory(
  call: Call,
  id: string,
  values = ['prototype', 'lt100', 'free', 'lovable', 'recommend'],
) {
  let r;
  for (const [i, q] of ['maturity', 'scale', 'budget', 'tool', 'preferences'].entries())
    r = await answer(call, id, q, values[i]!);
  return r!;
}

describe('Tech Grill (Module 03)', () => {
  it('starts only after Continue to Tech Stack (user flow 1–2)', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, COFFEE);
    expect((await call('tech_state', { projectId: id })).text).toMatch(/INVALID_STATE/);
  });

  it('asks the five mandatory questions one at a time, prefilled when known, never skippable (FR-01/02)', async () => {
    const { call } = await connectTestClient();
    const id = await toTech(call);
    const s = (await call('tech_state', { projectId: id })).data;
    expect(s).toMatchObject({ phase: 'mandatory', progress: { answered: 0, total: 5 } });
    expect(s.question).toMatchObject({ id: 'maturity', prefill: { value: 'prototype' } });
    expect(s.question.options.map((o: any) => o.value)).toEqual([
      'prototype',
      'mvp',
      'production',
      'not-sure',
    ]);
    const skip = await call('tech_answer', { projectId: id, questionId: 'maturity', skip: true });
    expect(skip.text).toMatch(/required/);
    const bad = await answer(call, id, 'maturity', 'enterprise');
    expect(bad.text).toMatch(/VALIDATION/);
    const out = await answer(call, id, 'maturity', 'not-sure'); // "Not sure" is a valid answer
    expect(out.data.question.id).toBe('scale');
    const early = await answer(call, id, 'tool', 'lovable');
    expect(early.text).toMatch(/not open/); // in order
  });

  it('then asks only relevant optional questions, which can be skipped or ended (FR-03, BR-03)', async () => {
    const { call } = await connectTestClient();
    const id = await toTech(call);
    const r = (await mandatory(call, id)).data;
    expect(r.phase).toBe('dynamic');
    expect(r.question.kind).toBe('dynamic');
    const asked: string[] = [r.question.topic];
    const skipped = (
      await call('tech_answer', { projectId: id, questionId: r.question.id, skip: true })
    ).data;
    if (skipped.question) asked.push(skipped.question.topic);
    expect(asked).not.toContain('payments'); // "no payment in the app" is already known (BR-05)
    expect(asked).not.toContain('hosting'); // Lovable hosts it
    const done = (await call('tech_continue', { projectId: id })).data;
    expect(done.phase).toBe('review');
    expect(done.technicalBlueprint.unresolved.length).toBeGreaterThan(0); // skipped → unresolved
  });

  it('recommends a simple stack with reasons and Now/Future scope, then accepts it (FR-08/11)', async () => {
    const { call } = await connectTestClient();
    const id = await toTech(call);
    await mandatory(call, id);
    const review = (await call('tech_continue', { projectId: id })).data;
    const ds = review.technicalBlueprint.decisions;
    const area = (a: string) => ds.find((d: any) => d.area === a);
    expect(area('tool')).toMatchObject({ choice: 'Lovable', source: 'user' });
    expect(area('architecture').choice).toMatch(/Single frontend app/);
    expect(area('data').scope).toBe('now');
    expect(area('backend').scope).toBe('future');
    expect(ds.every((d: any) => d.reason)).toBe(true);
    expect(ds.some((d: any) => /micro-?service/i.test(d.choice))).toBe(false);

    // The prompt needs a confirmed stack (BR-12).
    expect((await call('generate_prompt', { projectId: id, toolId: 'lovable' })).text).toMatch(
      /Confirm your Tech Stack/,
    );
    const accepted = (await call('tech_accept', { projectId: id })).data;
    expect(accepted.phase).toBe('confirmed');
    const { prompt } = (await call('generate_prompt', { projectId: id })).data;
    expect(prompt.toolId).toBe('lovable');
    expect(prompt.markdown).toContain('## Technical Setup');
    expect(prompt.markdown).toContain('## Planned for Later (do NOT build now)');
    expect(prompt.markdown).toContain('Preferred stack: React + Vite + Tailwind CSS + shadcn/ui');
  });

  it('customizing keeps the user choice, warns about incompatibility, and needs re-confirmation (FR-09, BR-06)', async () => {
    const { call } = await connectTestClient();
    const id = await toTech(call);
    await mandatory(call, id);
    await call('tech_continue', { projectId: id });
    await call('tech_accept', { projectId: id });
    const r = (await call('tech_customize', { projectId: id, area: 'frontend', choice: 'Vue 3' }))
      .data;
    const fe = r.technicalBlueprint.decisions.find((d: any) => d.area === 'frontend');
    expect(fe).toMatchObject({ choice: 'Vue 3', source: 'user' });
    expect(fe.warning).toMatch(/Lovable works best with React/);
    expect(r.technicalBlueprint.confirmed).toBe(false);
    const complex = (
      await call('tech_customize', {
        projectId: id,
        area: 'architecture',
        choice: 'Microservices on Kubernetes',
      })
    ).data;
    expect(
      complex.technicalBlueprint.decisions.find((d: any) => d.area === 'architecture').warning,
    ).toMatch(/complexity/);
  });

  it('"Recommend for me" picks a tool; editing an answer re-evaluates and keeps customizations (FR-07, FR-05)', async () => {
    const { call } = await connectTestClient();
    const id = await toTech(call);
    await mandatory(call, id, ['prototype', 'lt100', 'free', 'recommend', 'recommend']);
    await call('tech_continue', { projectId: id });
    await call('tech_customize', { projectId: id, area: 'ui', choice: 'MUI' });
    const edited = (await answer(call, id, 'maturity', 'production')).data;
    const ds = edited.technicalBlueprint.decisions;
    expect(ds.find((d: any) => d.area === 'tool').source).toBe('recommended');
    expect(ds.find((d: any) => d.area === 'architecture').choice).toMatch(/Modular/);
    expect(ds.find((d: any) => d.area === 'ui').choice).toBe('MUI');
  });

  it('adapts wording to the detail level and switches language (FR-04, FR-12)', async () => {
    const { call } = await connectTestClient();
    const id = await toTech(call);
    await mandatory(
      call,
      id,
      ['prototype', 'lt100', 'free', 'lovable', 'recommend'].slice(0, 3).concat([]) as string[],
    );
    const vibe = (await call('tech_set_detail', { projectId: id, detailLevel: 'vibe-coder' })).data;
    expect(vibe.question.text).toMatch(/Target AI coding tool/);
    const arabic = await connectTestClient();
    const aid = await toTech(arabic.call, 'تطبيق لمقهى: قائمة وطلبات للاستلام ونقاط ولاء');
    const q = (await arabic.call('tech_state', { projectId: aid })).data.question;
    expect(q.text).toMatch(/[؀-ۿ]/);
  });

  it('uses an AI-written optional question when the AI can interview', async () => {
    const fake = createFakeAiClient();
    const ai: AiClient = {
      ...fake,
      canInterview: true,
      async grillRound() {
        return { questions: [], done: true, understanding: 'ok' };
      },
      async techQuestion(i) {
        return {
          topic: i.candidates[0]!,
          title: 'Coffee accounts',
          text: 'Should customers keep their stars on a real account after the demo?',
          whyAsking: 'Decides the backend.',
          answerType: 'single',
          options: [
            { value: 'real', label: 'Yes' },
            { value: 'demo', label: 'Not yet' },
          ],
          recommended: 'real',
        };
      },
    };
    const { call } = await connectTestClient(ai);
    const id = await toTech(call);
    const r = (await mandatory(call, id)).data;
    expect(r.question).toMatchObject({ kind: 'dynamic', title: 'Coffee accounts' });
  });

  it('get_technical_blueprint returns the Module 03 output', async () => {
    const { call } = await connectTestClient();
    const id = await toTech(call);
    await mandatory(call, id, ['not-sure', 'not-sure', 'flexible', 'lovable', 'recommend']);
    await call('tech_continue', { projectId: id });
    await call('tech_accept', { projectId: id });
    const tb = (await call('get_technical_blueprint', { projectId: id })).data;
    for (const k of [
      'projectMaturity',
      'expectedScale',
      'budget',
      'aiCodingTool',
      'technicalPreferences',
      'frontendFramework',
      'uiLibrary',
      'architecture',
      'dataAndIntegrations',
      'scalability',
      'confirmedDecisions',
      'unresolvedAssumptions',
    ])
      expect(tb).toHaveProperty(k);
    expect(tb.unresolvedAssumptions.length).toBe(3); // not-sure maturity/scale, flexible budget
    expect(tb.confirmed).toBe(true);
  });
});
