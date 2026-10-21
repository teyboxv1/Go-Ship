import { describe, expect, it } from 'vitest';
import { questionBank } from '@go-ship/content';
import type { Answer, BlueprintItem } from '@go-ship/schemas';
import { computeCoverage } from './coverage';
import { bankFor, QUESTION_BUDGET, selectNextQuestion } from './select-next';
import { bankAnswer, emptyBlueprint } from './test-helpers';

const ctx = { projectType: 'landing-page', expertise: 'non-technical' } as const;
const item = (id: string, over: Partial<BlueprintItem> = {}): BlueprintItem => ({
  id,
  text: `text ${id}`,
  source: 'user',
  status: 'confirmed',
  ...over,
});

describe('grill-up selection', () => {
  it('asks the highest-priority bank question first, phrased for the expertise level', () => {
    const q = selectNextQuestion(questionBank, [], ctx, emptyBlueprint())!;
    expect(q.kind).toBe('bank');
    expect(q.recommended.value).toBeTruthy();
    expect(['pages-list', 'nav-main-journey']).toContain(q.id);
    if (q.id === 'pages-list') expect(q.text).toMatch(/separate pages/);
  });

  it('never repeats a question, respects dependencies and stays within budget', () => {
    const answers: Answer[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < QUESTION_BUDGET; i++) {
      const q = selectNextQuestion(questionBank, answers, ctx, emptyBlueprint());
      if (!q) break;
      expect(seen.has(q.id)).toBe(false);
      const tpl = questionBank.find((t) => t.id === q.id)!;
      expect(tpl.dependsOn.every((d) => seen.has(d))).toBe(true);
      seen.add(q.id);
      answers.push(bankAnswer(q.id, q.section));
    }
    expect(computeCoverage(bankFor(questionBank, ctx), answers).done).toBe(true);
    expect(answers.length).toBeGreaterThanOrEqual(10);
  });

  it('covers every section for every project type', () => {
    for (const projectType of ['landing-page', 'web-app', 'saas-dashboard'] as const) {
      const cov = computeCoverage(
        bankFor(questionBank, { projectType, expertise: 'vibe-coder' }),
        [],
      );
      for (const s of Object.values(cov.sections)) expect(s.required).toBeGreaterThan(0);
    }
  });

  it('order: conflicts → assumptions → bank → follow-ups', () => {
    const bp = emptyBlueprint({
      pages: [item('i1', { source: 'inferred', status: 'unconfirmed' })],
      openQuestions: [
        item('c1', { source: 'inferred', status: 'unconfirmed', tag: 'conflict' }),
        item('o1', { source: 'inferred', status: 'unconfirmed' }),
      ],
    });
    expect(selectNextQuestion(questionBank, [], ctx, bp)!.id).toBe('challenge:c1');
    bp.openQuestions[0]!.status = 'confirmed';
    expect(selectNextQuestion(questionBank, [], ctx, bp)!.id).toBe('confirm:i1');
    bp.pages[0]!.status = 'confirmed';
    expect(selectNextQuestion(questionBank, [], ctx, bp)!.kind).toBe('bank');
    const all = bankFor(questionBank, ctx).map((q) => bankAnswer(q.id, q.section));
    expect(selectNextQuestion(questionBank, all, ctx, bp)!.id).toBe('followup:o1');
  });

  it('does not ask cold what the Blueprint already knows (prefilled confirmation)', () => {
    const bp = emptyBlueprint({ userFlows: [item('f1', { text: 'Visitor → order cake' })] });
    const answers = [bankAnswer('pages-list', 'pages-structure')];
    let q = selectNextQuestion(questionBank, answers, ctx, bp)!;
    while (q && q.id !== 'nav-main-journey') {
      answers.push(bankAnswer(q.id, q.section));
      q = selectNextQuestion(questionBank, answers, ctx, bp)!;
    }
    expect(q.prefilled).toBe(true);
    expect(q.recommended.value).toBe('Visitor → order cake');
  });

  it('deeper=true keeps asking after coverage is sufficient', () => {
    const relevant = bankFor(questionBank, ctx);
    const answers: Answer[] = [];
    let q = selectNextQuestion(questionBank, answers, ctx, emptyBlueprint());
    while (q) {
      answers.push(bankAnswer(q.id, q.section));
      q = selectNextQuestion(questionBank, answers, ctx, emptyBlueprint());
    }
    expect(answers.length).toBeLessThan(relevant.length);
    expect(
      selectNextQuestion(questionBank, answers, ctx, emptyBlueprint(), { deeper: true }),
    ).not.toBeNull();
  });
});
