import { techContinue, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerTechContinue = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'tech_continue',
    {
      title: 'Tech Grill: continue with recommendations',
      description:
        'Stage 3. The user chose "Continue with Recommendations": stop optional questions and show the recommended Tech Stack.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, techContinue, args),
  );
