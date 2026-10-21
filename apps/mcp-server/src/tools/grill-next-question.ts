import { grillNextQuestion, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGrillNextQuestion = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'grill_next_question',
    {
      title: 'Grill Up: next question',
      description:
        'Stage 2. Get the next Grill Up question with a recommended answer and the current coverage. Ask the user ONE question at a time. question=null means coverage is sufficient.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, grillNextQuestion, args),
  );
