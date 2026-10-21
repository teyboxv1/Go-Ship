import { extractBlueprint, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerExtractBlueprint = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'extract_blueprint',
    {
      title: 'Extract Blueprint',
      description:
        'Stage 1. AI reads the raw idea and builds a structured Blueprint. Items are tagged user (stated) or inferred (AI guess). Show inferred items to the user for confirmation.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, extractBlueprint, args),
  );
