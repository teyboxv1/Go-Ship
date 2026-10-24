import { techAccept, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerTechAccept = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'tech_accept',
    {
      title: 'Tech Grill: accept the Tech Stack',
      description:
        'Stage 3. Only when the USER accepts: confirms the Technical Blueprint, selects the AI coding tool and unlocks generate_prompt.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, techAccept, args),
  );
