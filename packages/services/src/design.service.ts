import { applyDesignChoice, buildDesignOptions, DomainError, projectTraits } from '@go-ship/core';
import { DesignChooseInputSchema, ProjectIdInputSchema, type DesignSystem } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

/** The three design directions for this project (UI UX Pro Max data, adapted by Go Ship). */
function optionsFor(ctx: ServiceContext, projectId: string) {
  const project = requireProject(ctx, projectId);
  const blueprint = requireBlueprint(ctx, projectId);
  return buildDesignOptions({
    blueprint,
    projectName: project.input.name,
    language: project.language,
    rtl: project.language === 'ar' || projectTraits(blueprint).rtl,
    data: ctx.content.design,
  });
}

/** The chosen design system, or the recommended one (unconfirmed) until the user picks. */
export function currentDesign(ctx: ServiceContext, projectId: string): DesignSystem {
  const saved = ctx.repos.designs.get(projectId);
  if (saved) return saved;
  const [recommended] = optionsFor(ctx, projectId);
  if (!recommended) throw new DomainError('INVALID_STATE', 'No design options available');
  return applyDesignChoice(projectId, recommended, {}, false);
}

/** Design Direction: three options plus the current choice. */
export function designOptions(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(ProjectIdInputSchema, raw);
  return logged(
    ctx,
    { stage: 'design', action: 'design_options', projectId: input.projectId, input: raw },
    () => ({
      options: optionsFor(ctx, input.projectId),
      current: currentDesign(ctx, input.projectId),
    }),
  );
}

/** Saves the user's pick with their tweaks (colors, fonts, mode); contrast is re-checked. */
export function chooseDesign(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(DesignChooseInputSchema, raw);
  return logged(
    ctx,
    { stage: 'design', action: 'choose_design', projectId: input.projectId, input: raw },
    () => {
      const option = optionsFor(ctx, input.projectId).find((o) => o.id === input.optionId);
      if (!option) throw new DomainError('NOT_FOUND', `Unknown design option "${input.optionId}"`);
      const design = applyDesignChoice(input.projectId, option, input.overrides);
      ctx.repos.designs.save(design, ctx.now());
      // A new design makes the saved prompt stale; it is regenerated from the prompt screen.
      if (requireProject(ctx, input.projectId).status === 'prompt-ready')
        ctx.repos.projects.setStatus(input.projectId, 'tool-selected', ctx.now());
      return { design };
    },
  );
}
