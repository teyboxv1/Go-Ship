import type { ProjectStatus, ProjectStep, StepId, StepStatus } from '@go-ship/schemas';
import { STEP_IDS } from '@go-ship/schemas';

export interface StepFacts {
  status: ProjectStatus;
  /** Grill Up answers given so far. */
  answers: number;
  /** Technical Blueprint confirmed (tech_accept). */
  techConfirmed: boolean;
  /** The user picked a design (otherwise the recommended one is used). */
  designChosen: boolean;
  /** A prompt has been generated for the current plan. */
  promptReady: boolean;
  totalPhases: number;
  donePhases: number[];
}

const ORDER: ProjectStatus[] = [
  'input',
  'extracted',
  'confirmed',
  'grilling',
  'grilled',
  'tech-stack',
  'tool-selected',
  'prompt-ready',
];
const atLeast = (s: ProjectStatus, min: ProjectStatus) => ORDER.indexOf(s) >= ORDER.indexOf(min);

/**
 * Where a project stands, step by step, for the step bar and the project home.
 * Pure: the caller gathers the facts. Details are short English facts; the UI may translate the step names.
 */
export function projectSteps(f: StepFacts): { steps: ProjectStep[]; next: StepId } {
  const done: Record<StepId, boolean> = {
    idea: atLeast(f.status, 'extracted'),
    grill: atLeast(f.status, 'tech-stack'),
    tech: f.techConfirmed,
    design: f.techConfirmed && (f.designChosen || f.promptReady),
    prompt: f.promptReady,
    build: f.totalPhases > 0 && f.donePhases.length >= f.totalPhases,
  };
  // A step can be visited once every step before it is done (design and prompt only need the tech step).
  const reachable: Record<StepId, boolean> = {
    idea: true,
    grill: atLeast(f.status, 'confirmed'),
    tech: atLeast(f.status, 'tech-stack'),
    design: f.techConfirmed,
    prompt: f.techConfirmed,
    build: f.promptReady,
  };
  const next = STEP_IDS.find((id) => !done[id]) ?? 'build';
  const detail: Record<StepId, string> = {
    idea: '',
    grill: f.answers ? `${f.answers} answers` : '',
    tech: f.techConfirmed ? 'Confirmed' : '',
    design: f.designChosen ? 'Chosen' : f.techConfirmed ? 'Recommended design' : '',
    prompt: f.promptReady ? `${f.totalPhases} phases` : '',
    build: f.totalPhases ? `${f.donePhases.length} of ${f.totalPhases} phases done` : '',
  };
  const status = (id: StepId): StepStatus =>
    id === next && !done[id] ? 'current' : done[id] ? 'done' : reachable[id] ? 'open' : 'locked';
  return { steps: STEP_IDS.map((id) => ({ id, status: status(id), detail: detail[id] })), next };
}
