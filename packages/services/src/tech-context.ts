import {
  availableStacks,
  capabilityProfile,
  chosenTool,
  DomainError,
  keepUserChoices,
  nextMandatory,
  productSignals,
  recommendStack,
  recommendTool,
  type FlowContext,
} from '@go-ship/core';
import type { Project, TechState, ToolProfile } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { requireBlueprint, requireProject } from './shared';

/** Tech Grill opens after "Continue to Tech Stack" and stays editable until the prompt is regenerated (BR-12). */
const TECH_STATES = ['tech-stack', 'tool-selected', 'prompt-ready'];

export function requireTechProject(ctx: ServiceContext, projectId: string): Project {
  const project = requireProject(ctx, projectId);
  if (!TECH_STATES.includes(project.status))
    throw new DomainError(
      'INVALID_STATE',
      'Tech Grill starts when you choose "Continue to Tech Stack"',
    );
  return project;
}

export const loadTech = (ctx: ServiceContext, project: Project): TechState =>
  ctx.repos.tech.get(project.id) ?? {
    projectId: project.id,
    version: 1,
    detailLevel: project.input.expertise,
    answers: [],
    pending: null,
    dynamicDone: false,
    decisions: [],
    assumptions: [],
    unresolved: [],
    confirmed: false,
  };

/** The user chose technical wording in the Tech Grill: they may change the backend stack. */
export const isTechnical = (ctx: ServiceContext, project: Project) =>
  loadTech(ctx, project).detailLevel !== 'non-technical';

export const saveTech = (ctx: ServiceContext, s: TechState): TechState => {
  const next = { ...s, version: s.version + 1 };
  ctx.repos.tech.save(next, ctx.now());
  // An unconfirmed stack means the saved prompt no longer matches the plan.
  const status = ctx.repos.projects.get(s.projectId)?.status;
  if (!next.confirmed && (status === 'tool-selected' || status === 'prompt-ready'))
    ctx.repos.projects.setStatus(s.projectId, 'tech-stack', ctx.now());
  return next;
};

export function flowContext(ctx: ServiceContext, project: Project): FlowContext {
  const bp = requireBlueprint(ctx, project.id);
  return {
    input: project.input,
    targetTool: project.targetTool,
    signals: productSignals(bp, project.input.projectType),
    copy: ctx.content.techCopy[project.language],
    profiles: ctx.content.toolProfiles,
  };
}

/** The user's explicit tool, or Go Ship's recommendation when they asked for one (FR-07, BR-06). */
export function resolveTool(
  ctx: ServiceContext,
  project: Project,
  s: TechState,
): { tool: ToolProfile; source: 'user' | 'recommended' } {
  const picked = chosenTool(s, ctx.content.toolProfiles);
  if (picked) return { tool: picked, source: 'user' };
  const own = s.answers.find((a) => a.questionId === 'dyn:ownership' && !a.skipped)?.value;
  const maturity = s.answers.find((a) => a.questionId === 'maturity')?.value;
  const wantsCode = own === 'yes' || (own !== 'no' && maturity === 'production');
  const rec = recommendTool(ctx.content.toolProfiles, {
    projectType: project.input.projectType,
    expertise: s.detailLevel,
    ...(own || maturity === 'production' ? { wantsCodeOwnership: wantsCode } : {}),
  });
  return {
    tool: ctx.content.toolProfiles.find((t) => t.id === rec.toolId)!,
    source: 'recommended',
  };
}

/** Re-evaluates the recommendation after any change; the user's customizations are kept (BR-06). */
export function refreshDecisions(ctx: ServiceContext, project: Project, s: TechState): TechState {
  if (nextMandatory(s)) return { ...s, decisions: [], assumptions: [], unresolved: [] };
  const { tool, source } = resolveTool(ctx, project, s);
  const c = flowContext(ctx, project);
  const bp = requireBlueprint(ctx, project.id);
  const r = recommendStack({
    state: s,
    signals: c.signals,
    tool,
    toolSource: source,
    copy: c.copy,
    backend: {
      caps: capabilityProfile(
        bp,
        ctx.repos.buildSpecs.get(project.id),
        s,
        project.input.projectType,
      ),
      rules: ctx.content.backend.stackRules,
      language: project.language,
      available: availableStacks(),
    },
  });
  return { ...s, ...r, decisions: keepUserChoices(r.decisions, s.decisions) };
}
