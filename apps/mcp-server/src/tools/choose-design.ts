import { chooseDesign, type ServiceContext } from '@go-ship/services';
import { DesignChooseInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerChooseDesign = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'choose_design',
    {
      title: 'Design Direction: choose a design',
      description:
        "Only with the USER's pick: saves a design option (optionId from design_options) with optional tweaks — primary/accent hex color, heading/body font, light/dark mode. Contrast is re-checked. The design flows into the prompt, phases and a project UI/UX skill file.",
      inputSchema: DesignChooseInputSchema.shape,
    },
    (args) => runTool(ctx, chooseDesign, args),
  );
