import { designOptions, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerDesignOptions = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'design_options',
    {
      title: 'Design Direction: three options',
      description:
        'After the Tech Stack is accepted, before generate_prompt. Returns 3 design directions (style, color palette, fonts, reasons, WCAG contrast checks; Arabic fonts for RTL) and the current choice. Show them to the user and let them pick or tweak.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, designOptions, args),
  );
