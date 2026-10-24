import { getProductBlueprint, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGetProductBlueprint = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'get_product_blueprint',
    {
      title: 'Grill Up: structured Product Blueprint',
      description:
        'Stage 2 output for Module 03: product overview, target users, core features, modules, user journeys, UI/UX direction, functional context, unresolved requirements, original context and preferred language — with confirmation status, topic coverage and readiness.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, getProductBlueprint, args),
  );
