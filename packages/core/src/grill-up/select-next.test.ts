import { describe, expect, it } from 'vitest';
import { questionBank } from '@go-ship/content';
import type { Answer } from '@go-ship/schemas';
import { bankFor, selectNextQuestion, QUESTION_BUDGET } from './select-next';
import { computeCoverage } from './coverage';

const ctx = { projectType: 'landing-page', expertise: 'non-technical' } as const;
const answer = (questionId: string, section: Answer['section']): Answer => ({
  id: `a_${questionId}`,
  projectId: 'p',
  questionId,
  section,
  questionText: 'q',
  value: 'v',
  skipped: false,
  createdAt: 't',
});

describe('grill-up selection', () => {
  it('asks the highest-priority question first, phrased for the expertise level', () => {
    const q = selectNextQuestion(questionBank, [], ctx)!;
    expect(q.recommended.value).toBeTruthy();
    expect(['pages-list', 'nav-main-journey']).toContain(q.id);
    if (q.id === 'pages-list') expect(q.text).toMatch(/separate pages/);
  });

  it('never repeats a question and respects dependencies', () => {
    const answers: Answer[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < QUESTION_BUDGET; i++) {
      const q = selectNextQuestion(questionBank, answers, ctx);
      if (!q) break;
      expect(seen.has(q.id)).toBe(false);
      const tpl = questionBank.find((t) => t.id === q.id)!;
      expect(tpl.dependsOn.every((d) => seen.has(d))).toBe(true);
      seen.add(q.id);
      answers.push(answer(q.id, q.section));
    }
    expect(computeCoverage(bankFor(questionBank, ctx), answers).done).toBe(true);
    expect(answers.length).toBeGreaterThanOrEqual(10);
    expect(answers.length).toBeLessThanOrEqual(QUESTION_BUDGET);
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
});
