import { checkBuild, type ServiceContext } from '@go-ship/services';
import { CheckBuildInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerCheckBuild = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'check_build',
    {
      title: 'Check the build (after each phase)',
      description:
        'After the user built a phase with their AI coding tool: read their project folder (projectRoot = absolute path on this computer, read-only) and check it against the Blueprint, the phase "Done when" list and the design system — missing pages, unlinked routes, missing loading/empty/error states, off-palette colors and fonts, RTL, out-of-scope backend code, features. Returns findings with file/line evidence, a score and check.fixPrompt: the exact fix prompt to paste (or the next phase when it passed). phase defaults to the first phase not passed yet. Show the summary and the top findings, then offer the fix prompt.',
      inputSchema: CheckBuildInputSchema.shape,
    },
    (args) => runTool(ctx, checkBuild, args),
  );
