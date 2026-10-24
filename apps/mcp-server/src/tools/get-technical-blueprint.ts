import { getTechnicalBlueprint, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGetTechnicalBlueprint = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'get_technical_blueprint',
    {
      title: 'Tech Grill: Technical Blueprint',
      description:
        'Stage 3 output: maturity, scale, budget, AI coding tool, preferences, frontend, UI, architecture, data & integrations, scalability, confirmed decisions and unresolved assumptions.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, getTechnicalBlueprint, args),
  );
