import { techCustomize, type ServiceContext } from '@go-ship/services';
import { TechCustomizeInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerTechCustomize = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'tech_customize',
    {
      title: 'Tech Grill: customize a recommendation',
      description:
        'Stage 3. Replace the choice for one area (frontend, ui, architecture, data, backend, hosting, auth, integrations, scalability). The user choice wins; a warning explains incompatibility or unnecessary complexity.',
      inputSchema: TechCustomizeInputSchema.shape,
    },
    (args) => runTool(ctx, techCustomize, args),
  );
