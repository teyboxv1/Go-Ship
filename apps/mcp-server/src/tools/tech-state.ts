import { techState, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerTechState = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'tech_state',
    {
      title: 'Tech Grill: current question',
      description:
        'Stage 3 (Module 03). Get the current Tech Grill question (ONE at a time) with options, a prefill when the answer is already known (ask the user to confirm or change it) and a recommendation. phase: mandatory (5 required questions, never skippable) → dynamic (optional, may be skipped) → review (show technicalBlueprint.decisions with reasons; offer Accept / Customize / Back to questions) → confirmed.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, techState, args),
  );
