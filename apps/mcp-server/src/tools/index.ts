import type { ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerAddMessage } from './add-message';
import { registerAnalyzeProject } from './analyze-project';
import { registerConfirmBlueprint } from './confirm-blueprint';
import { registerCreateProject } from './create-project';
import { registerExtractBlueprint } from './extract-blueprint';
import { registerGeneratePrompt } from './generate-prompt';
import { registerGetBlueprint } from './get-blueprint';
import { registerGetConversation } from './get-conversation';
import { registerGetRawInput } from './get-raw-input';
import { registerGrillAnswerRound } from './grill-answer-round';
import { registerGrillEditAnswer } from './grill-edit-answer';
import { registerGrillRound } from './grill-round';
import { registerListProjects } from './list-projects';
import { registerRecommendTool } from './recommend-tool';
import { registerRefineIdea } from './refine-idea';
import { registerSelectTool } from './select-tool';
import { registerStartProject } from './start-project';

export function registerTools(server: McpServer, ctx: ServiceContext): void {
  for (const register of [
    registerStartProject,
    registerAddMessage,
    registerAnalyzeProject,
    registerGetConversation,
    registerRefineIdea,
    registerGrillRound,
    registerGrillAnswerRound,
    registerGrillEditAnswer,
    registerGetBlueprint,
    registerRecommendTool,
    registerSelectTool,
    registerGeneratePrompt,
    registerListProjects,
    // Legacy structured flow (kept for scripts/tests)
    registerCreateProject,
    registerGetRawInput,
    registerExtractBlueprint,
    registerConfirmBlueprint,
  ]) {
    register(server, ctx);
  }
}
