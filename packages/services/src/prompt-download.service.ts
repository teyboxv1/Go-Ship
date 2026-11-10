import {
  DomainError,
  phaseFileName,
  promptBundle,
  promptFolderName,
  zipFiles,
} from '@go-ship/core';
import { PromptDownloadInputSchema } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { listFollowUps } from './follow-up.service';
import { latestPrompt, projectProgress } from './progress.service';
import { parseInput } from './shared';

/** A file the browser saves. */
export interface DownloadFile {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

/**
 * The current project's prompts as files: one build phase as `.md`, or every prompt (phases in
 * build order, the full prompt, next prompts) in one ZIP. Only the saved prompt for the
 * current plan is used — no AI call.
 */
export function downloadPrompts(ctx: ServiceContext, raw: unknown): DownloadFile {
  const input = parseInput(PromptDownloadInputSchema, raw);
  const { prompt } = latestPrompt(ctx, { projectId: input.projectId });
  if (!prompt)
    throw new DomainError('INVALID_STATE', 'Create the prompts first, then download them');
  const { progress } = projectProgress(ctx, { projectId: input.projectId });

  if (input.phase !== undefined) {
    const phase = prompt.phases[input.phase - 1];
    if (!phase) throw new DomainError('NOT_FOUND', `There is no phase ${input.phase}`);
    return {
      filename: phaseFileName(input.phase, prompt.phases.length, phase.title),
      contentType: 'text/markdown; charset=utf-8',
      bytes: new TextEncoder().encode(phase.markdown),
    };
  }
  const files = promptBundle({
    projectName: progress.projectName,
    toolName: progress.toolName ?? 'your AI coding tool',
    prompt,
    followUps: listFollowUps(ctx, { projectId: input.projectId }).followUps,
  });
  return {
    filename: `${promptFolderName(progress.projectName)}.zip`,
    contentType: 'application/zip',
    bytes: zipFiles(files, new Date(ctx.now())),
  };
}
