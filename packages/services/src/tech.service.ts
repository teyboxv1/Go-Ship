import { DomainError, isValidAnswer, nextMandatory, techPhase, warningFor } from '@go-ship/core';
import {
  MANDATORY_TECH,
  ProjectIdInputSchema,
  TechAnswerInputSchema,
  TechCustomizeInputSchema,
  TechDetailInputSchema,
  type Project,
  type TechAnswer,
  type TechState,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, parseInput } from './shared';
import {
  loadTech,
  refreshDecisions,
  requireTechProject,
  resolveTool,
  saveTech,
} from './tech-context';
import { answeredQuestions, currentQuestion } from './tech-question';

/** What the Tech Grill screen shows: phase, current question, progress, answers, recommendation. */
async function view(ctx: ServiceContext, project: Project, initial: TechState) {
  const { state, question } = await currentQuestion(ctx, project, initial);
  const answered = MANDATORY_TECH.filter((id) => state.answers.some((a) => a.questionId === id));
  return {
    phase: techPhase(state),
    question,
    progress: { answered: answered.length, total: MANDATORY_TECH.length },
    /** Answered questions with their options, so past answers can be edited (FR-05, 5.2). */
    history: answeredQuestions(ctx, project, state),
    technicalBlueprint: state,
  };
}

const run = <T>(
  ctx: ServiceContext,
  action: string,
  projectId: string,
  raw: unknown,
  fn: () => Promise<T> | T,
) => logged(ctx, { stage: 'tech', action, projectId, input: raw, usesAi: true }, fn);

/** Module 03: current Tech Grill state and question. */
export function techState(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return run(ctx, 'tech_state', projectId, raw, async () => {
    const project = requireTechProject(ctx, projectId);
    return view(ctx, project, loadTech(ctx, project));
  });
}

/** Answer (or edit) a question. Mandatory questions need a valid answer; optional ones may be skipped. */
export function techAnswer(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(TechAnswerInputSchema, raw);
  return run(ctx, 'tech_answer', input.projectId, raw, async () => {
    const project = requireTechProject(ctx, input.projectId);
    const s = loadTech(ctx, project);
    const existing = s.answers.find((a) => a.questionId === input.questionId);
    const { question } = existing ? { question: null } : await currentQuestion(ctx, project, s);
    const q = question?.id === input.questionId ? question : null;
    if (!q && !existing)
      throw new DomainError(
        'CONFLICT',
        `Question ${input.questionId} is not open — load the current question`,
      );
    const kind = q?.kind ?? existing!.kind;
    if (input.skip && kind === 'mandatory')
      throw new DomainError(
        'VALIDATION',
        'This question is required — pick an answer or "Not sure / Recommend for me"',
      );
    if (!input.skip && q && !isValidAnswer(q, input.value, input.detail))
      throw new DomainError(
        'VALIDATION',
        `"${input.value}" is not a valid answer for "${q.title}"`,
      );
    if (!input.skip && !q && !input.value.trim() && !input.detail.trim())
      throw new DomainError('VALIDATION', 'Answer cannot be empty');
    const answer: TechAnswer = {
      questionId: input.questionId,
      kind,
      topic: q?.topic ?? existing!.topic,
      questionText: q?.text ?? existing!.questionText,
      value: input.skip ? '' : input.value.trim(),
      detail: input.detail.trim(),
      skipped: input.skip,
      answeredAt: ctx.now(),
    };
    const answers = [...s.answers.filter((a) => a.questionId !== answer.questionId), answer];
    const pending = s.pending?.id === answer.questionId ? null : s.pending;
    // Any change needs a new confirmation before prompt generation (BR-12).
    const next = refreshDecisions(ctx, project, { ...s, answers, pending, confirmed: false });
    return view(ctx, project, saveTech(ctx, next));
  });
}

/** "Continue with Recommendations": end optional questioning (BR-03). */
export function techContinue(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return run(ctx, 'tech_continue', projectId, raw, async () => {
    const project = requireTechProject(ctx, projectId);
    const s = loadTech(ctx, project);
    if (nextMandatory(s))
      throw new DomainError('INVALID_STATE', 'Answer the five required questions first');
    const next = refreshDecisions(ctx, project, { ...s, dynamicDone: true, pending: null });
    return view(ctx, project, saveTech(ctx, next));
  });
}

/** "Back to Questions" → more optional questions may be asked again. */
export function techReopen(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return run(ctx, 'tech_reopen', projectId, raw, async () => {
    const project = requireTechProject(ctx, projectId);
    const s = loadTech(ctx, project);
    return view(ctx, project, saveTech(ctx, { ...s, dynamicDone: false, confirmed: false }));
  });
}

/** Change how technical the wording is (FR-04). */
export function techSetDetail(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(TechDetailInputSchema, raw);
  return run(ctx, 'tech_set_detail', input.projectId, raw, async () => {
    const project = requireTechProject(ctx, input.projectId);
    const s = loadTech(ctx, project);
    // An open optional question is re-worded at the new level.
    return view(
      ctx,
      project,
      saveTech(ctx, { ...s, detailLevel: input.detailLevel, pending: null }),
    );
  });
}

/** Customize one recommendation (FR-09). The user's choice is kept; warnings explain risks. */
export function techCustomize(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(TechCustomizeInputSchema, raw);
  return run(ctx, 'tech_customize', input.projectId, raw, async () => {
    const project = requireTechProject(ctx, input.projectId);
    const s = loadTech(ctx, project);
    if (techPhase(s) === 'mandatory' || !s.decisions.length)
      throw new DomainError('INVALID_STATE', 'Finish the questions to get a recommendation first');
    if (input.area === 'tool')
      throw new DomainError('VALIDATION', 'Change the AI coding tool by editing the tool question');
    const { tool } = resolveTool(ctx, project, s);
    const maturity = s.answers.find((a) => a.questionId === 'maturity')?.value ?? '';
    const copy = ctx.content.techCopy[project.language];
    const decisions = s.decisions.map((d) => {
      if (d.area !== input.area) return d;
      const warning = warningFor({ area: d.area, choice: input.choice }, tool, maturity, copy);
      return {
        area: d.area,
        scope: d.scope,
        reason: d.reason,
        choice: input.choice,
        source: 'user' as const,
        ...(warning ? { warning } : {}),
      };
    });
    return view(ctx, project, saveTech(ctx, { ...s, decisions, confirmed: false }));
  });
}

/** "Accept Recommendations": confirm the Technical Blueprint and hand it to prompt generation (FR-11, BR-12). */
export function techAccept(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return run(ctx, 'tech_accept', projectId, raw, async () => {
    const project = requireTechProject(ctx, projectId);
    const s = loadTech(ctx, project);
    if (nextMandatory(s))
      throw new DomainError('INVALID_STATE', 'Answer the five required questions first');
    const ready = s.decisions.length ? s : refreshDecisions(ctx, project, s);
    const { tool } = resolveTool(ctx, project, ready);
    const at = ctx.now();
    const saved = ctx.repos.transaction(() => {
      const out = saveTech(ctx, { ...ready, dynamicDone: true, pending: null, confirmed: true });
      ctx.repos.projects.setTargetTool(projectId, tool.id, at);
      ctx.repos.projects.setStatus(projectId, 'tool-selected', at);
      return out;
    });
    return view(ctx, requireTechProject(ctx, projectId), saved);
  });
}
