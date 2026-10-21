import {
  COVERAGE_SECTIONS,
  type Answer,
  type CoverageState,
  type QuestionTemplate,
} from '@go-ship/schemas';

/** A section is sufficient when it has min(2, available questions) answered (skips count as handled). Bank and AI interview answers count. */
export function computeCoverage(bank: QuestionTemplate[], answers: Answer[]): CoverageState {
  const bankAnswers = answers.filter((a) => a.kind === 'bank' || a.kind === 'ai');
  const sections: CoverageState['sections'] = {};
  for (const section of COVERAGE_SECTIONS) {
    const available = bank.filter((q) => q.section === section).length;
    const required = Math.min(2, available);
    const answered = bankAnswers.filter((a) => a.section === section).length;
    sections[section] = { answered, required, sufficient: answered >= required };
  }
  const list = Object.values(sections);
  const req = list.reduce((a, s) => a + s.required, 0);
  const got = list.reduce((a, s) => a + Math.min(s.answered, s.required), 0);
  const percent = req === 0 ? 100 : Math.round((got / req) * 100);
  return { sections, percent, done: list.every((s) => s.sufficient) };
}
