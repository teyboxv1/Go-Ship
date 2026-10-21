import { recommendTool, RecommendToolInputSchema, type ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerRecommendTool = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'recommend_tool',
    {
      title: 'Recommend AI coding tool',
      description:
        'Stage 3. Rule-based AI coding tool recommendation with reason and alternatives.',
      inputSchema: RecommendToolInputSchema.shape,
    },
    (args) => runTool(ctx, recommendTool, args),
  );
