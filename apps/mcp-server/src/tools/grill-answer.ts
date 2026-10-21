import { grillAnswer, type ServiceContext } from '@go-ship/services';
import { AnswerInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGrillAnswer = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'grill_answer',
    {
      title: 'Grill Up: answer',
      description:
        'Stage 2. Submit the user\'s answer verbatim (or skip=true for "not sure"). Returns the Blueprint diff, updated coverage and the next question.',
      inputSchema: AnswerInputSchema.shape,
    },
    (args) => runTool(ctx, grillAnswer, args),
  );
