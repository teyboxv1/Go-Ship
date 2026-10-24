import { editBlueprint, type ServiceContext } from '@go-ship/services';
import { EditBlueprintInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerEditBlueprint = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'edit_blueprint',
    {
      title: 'Grill Up: edit the Live Blueprint',
      description:
        "Stage 2. Apply the user's direct Blueprint edits: `patch` for items (add, change text, confirm/reject/restore via status, remove) and `structure` for modules and journeys (module.add/rename/remove/confirm/confirmAll/move, feature.assign, journey.add/remove/confirm, step.add/edit/remove/move). Edits become confirmed requirements; questions they resolve are dropped. Returns topics and readiness.",
      inputSchema: EditBlueprintInputSchema.shape,
    },
    (args) => runTool(ctx, editBlueprint, args),
  );
