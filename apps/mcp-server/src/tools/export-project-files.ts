import {
  exportProjectFiles,
  GeneratePromptInputSchema,
  type ServiceContext,
} from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerExportProjectFiles = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'export_project_files',
    {
      title: 'Prompt: export project files',
      description:
        "Stage 4. Files that keep the AI coding tool on track across all later prompts: the tool rules file (CLAUDE.md, .cursor/rules/project.mdc, AGENTS.md, replit.md, or PROJECT_KNOWLEDGE.md for other app builders; they include the folder structure), docs/spec.md and docs/phases.md. Offer to write them into the user's project (Claude Code / Cursor / Codex) or tell them where to paste them.",
      inputSchema: GeneratePromptInputSchema.shape,
    },
    (args) => runTool(ctx, exportProjectFiles, args),
  );
