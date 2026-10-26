import { describe, expect, it } from 'vitest';
import { projectSteps, type StepFacts } from './steps';

const base: StepFacts = {
  status: 'input',
  answers: 0,
  techConfirmed: false,
  designChosen: false,
  promptReady: false,
  totalPhases: 0,
  donePhases: [],
};
const statuses = (f: Partial<StepFacts>) =>
  Object.fromEntries(projectSteps({ ...base, ...f }).steps.map((s) => [s.id, s.status]));

describe('projectSteps', () => {
  it('a new idea: only the idea step is open', () => {
    expect(statuses({})).toEqual({
      idea: 'current',
      grill: 'locked',
      tech: 'locked',
      design: 'locked',
      prompt: 'locked',
      build: 'locked',
    });
  });

  it('during Grill Up the earlier step is done and later ones are locked', () => {
    const r = projectSteps({ ...base, status: 'grilling', answers: 4 });
    expect(r.next).toBe('grill');
    expect(r.steps[1]).toEqual({ id: 'grill', status: 'current', detail: '4 answers' });
    expect(r.steps[0]!.status).toBe('done');
    expect(r.steps[2]!.status).toBe('locked');
  });

  it('a finished project: everything before Build is done and Build shows phase progress', () => {
    const r = projectSteps({
      ...base,
      status: 'prompt-ready',
      answers: 9,
      techConfirmed: true,
      promptReady: true,
      totalPhases: 4,
      donePhases: [1],
    });
    expect(r.next).toBe('build');
    expect(r.steps.map((s) => s.status)).toEqual([
      'done',
      'done',
      'done',
      'done',
      'done',
      'current',
    ]);
    expect(r.steps[5]!.detail).toBe('1 of 4 phases done');
  });

  it('after confirming the stack, design is the next step and the prompt can be opened', () => {
    const s = statuses({ status: 'tool-selected', techConfirmed: true });
    expect(s.design).toBe('current');
    expect(s.prompt).toBe('open');
    expect(s.build).toBe('locked');
  });
});
