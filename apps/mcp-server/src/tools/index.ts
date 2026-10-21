import type { ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerConfirmBlueprint } from './confirm-blueprint';
import { registerCreateProject } from './create-project';
import { registerExtractBlueprint } from './extract-blueprint';
import { registerGeneratePrompt } from './generate-prompt';
import { registerGetBlueprint } from './get-blueprint';
import { registerGetRawInput } from './get-raw-input';
import { registerGrillAnswer } from './grill-answer';
import { registerGrillEditAnswer } from './grill-edit-answer';
import { registerGrillNextQuestion } from './grill-next-question';
import { registerListProjects } from './list-projects';
import { registerRecommendTool } from './recommend-tool';
import { registerSelectTool } from './select-tool';

export function registerTools(server: McpServer, ctx: ServiceContext): void {
  for (const register of [
    registerCreateProject,
    registerGetRawInput,
    registerExtractBlueprint,
    registerConfirmBlueprint,
    registerGrillNextQuestion,
    registerGrillAnswer,
    registerGrillEditAnswer,
    registerGetBlueprint,
    registerRecommendTool,
    registerSelectTool,
    registerGeneratePrompt,
    registerListProjects,
  ]) {
    register(server, ctx);
  }
}
