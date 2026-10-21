import { grillEditAnswer, type ServiceContext } from '@go-ship/services';
import { EditAnswerInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGrillEditAnswer = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'grill_edit_answer',
    {
      title: 'Grill Up: edit answer',
      description:
        'Stage 2. Change a past answer (answerId from get_blueprint). Blueprint items it created are replaced; reviewQuestionIds lists later answers that may need revisiting.',
      inputSchema: EditAnswerInputSchema.shape,
    },
    (args) => runTool(ctx, grillEditAnswer, args),
  );
