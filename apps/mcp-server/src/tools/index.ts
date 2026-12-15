import type { ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  registerBackendDecisions,
  registerConfirmBackendDecisions,
  registerPreviewBackendDecisions,
  registerSetSignUpRoles,
} from './backend-decisions';
import { registerBackendPlan } from './backend-plan';
import { registerCheckBackend } from './check-backend';
import { registerChooseBackendStack } from './choose-backend-stack';
import { registerCheckBuild } from './check-build';
import { registerGenerateBackendPrompt } from './generate-backend-prompt';
import { registerListBuildChecks } from './list-build-checks';
import { registerAddMessage } from './add-message';
import { registerAnalyzeProject } from './analyze-project';
import { registerConfirmBlueprint } from './confirm-blueprint';
import { registerContinueToTechStack } from './continue-to-tech-stack';
import { registerCreateProject } from './create-project';
import { registerEditBlueprint } from './edit-blueprint';
import { registerExportProjectFiles } from './export-project-files';
import { registerExtractBlueprint } from './extract-blueprint';
import { registerFollowUp } from './follow-up';
import { registerListFollowUps } from './list-follow-ups';
import { registerGeneratePrompt } from './generate-prompt';
import { registerGetBlueprint } from './get-blueprint';
import { registerGetConversation } from './get-conversation';
import { registerGetProductBlueprint } from './get-product-blueprint';
import { registerGetRawInput } from './get-raw-input';
import { registerGrillAnswerRound } from './grill-answer-round';
import { registerGrillEditAnswer } from './grill-edit-answer';
import { registerGrillRound } from './grill-round';
import { registerListProjects } from './list-projects';
import { registerProvideAiResult } from './provide-ai-result';
import { registerRecommendTool } from './recommend-tool';
import { registerRefineIdea } from './refine-idea';
import { registerSelectTool } from './select-tool';
import { registerStartProject } from './start-project';
import { registerTechState } from './tech-state';
import { registerTechAnswer } from './tech-answer';
import { registerTechContinue } from './tech-continue';
import { registerTechReopen } from './tech-reopen';
import { registerTechSetDetail } from './tech-set-detail';
import { registerTechCustomize } from './tech-customize';
import { registerTechAccept } from './tech-accept';
import { registerDesignOptions } from './design-options';
import { registerChooseDesign } from './choose-design';
import { registerGetTechnicalBlueprint } from './get-technical-blueprint';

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
    registerEditBlueprint,
    registerContinueToTechStack,
    registerGetProductBlueprint,
    registerTechState,
    registerTechAnswer,
    registerTechContinue,
    registerTechReopen,
    registerTechSetDetail,
    registerTechCustomize,
    registerTechAccept,
    registerDesignOptions,
    registerChooseDesign,
    registerGetTechnicalBlueprint,
    registerRecommendTool,
    registerSelectTool,
    registerGeneratePrompt,
    registerExportProjectFiles,
    registerFollowUp,
    registerCheckBuild,
    registerListBuildChecks,
    // Phase 2: the real backend for the user's app
    registerBackendPlan,
    registerBackendDecisions,
    registerConfirmBackendDecisions,
    registerPreviewBackendDecisions,
    registerSetSignUpRoles,
    registerChooseBackendStack,
    registerGenerateBackendPrompt,
    registerCheckBackend,
    registerListFollowUps,
    registerListProjects,
    registerProvideAiResult,
    // Legacy structured flow (kept for scripts/tests)
    registerCreateProject,
    registerGetRawInput,
    registerExtractBlueprint,
    registerConfirmBlueprint,
  ]) {
    register(server, ctx);
  }
}
