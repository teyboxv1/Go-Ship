export { forUser, type ServiceContext } from './context';
export { createServiceContext, type CreateContextOptions } from './container';
export * from './project.service';
export * from './blueprint.service';
export * from './grill.service';
export * from './tool.service';
export * from './prompt.service';
export * from './auth.service';
export * from './input.service';
export * from './analysis.service';
export * from './attachment.service';
export * from './blueprint-edit.service';
export * from './discovery-output.service';
export * from './tech.service';
export * from './tech-output.service';
export * from './ai-host.service';
export * from './follow-up.service';
export * from './design.service';
export type { Round } from './grill-round';
export { DomainError, isDomainError } from '@go-ship/core';
export * from './build-check.service';

/** Which AI provider the environment selects ('none' = not configured; the app never runs offline). */
export { aiProviderFromEnv, AI_NOT_CONFIGURED_MESSAGE } from '@go-ship/ai';
export { ensureBuildSpec } from './build-spec.service';
export * from './progress.service';
export * from './prompt-download.service';
