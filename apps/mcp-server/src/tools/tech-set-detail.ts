import { techSetDetail, type ServiceContext } from '@go-ship/services';
import { TechDetailInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerTechSetDetail = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'tech_set_detail',
    {
      title: 'Tech Grill: change detail level',
      description:
        'Stage 3. Change how technical the questions are worded: non-technical, semi-technical or vibe-coder.',
      inputSchema: TechDetailInputSchema.shape,
    },
    (args) => runTool(ctx, techSetDetail, args),
  );
