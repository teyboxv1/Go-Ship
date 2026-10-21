import { confirmBlueprint, ConfirmInputSchema, type ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerConfirmBlueprint = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'confirm_blueprint',
    {
      title: 'Confirm Blueprint',
      description:
        "Stage 1. Apply the user's corrections: add items, update text/status (confirmed|rejected), remove items. Set finalize=true when the user is done reviewing to unlock Grill Up.",
      inputSchema: ConfirmInputSchema.shape,
    },
    (args) => runTool(ctx, confirmBlueprint, args),
  );
