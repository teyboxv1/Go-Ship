import { grillAnswerRound, type ServiceContext } from '@go-ship/services';
import { AnswerRoundInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGrillAnswerRound = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'grill_answer_round',
    {
      title: 'Grill Up: answer round',
      description:
        'Stage 2. Submit answers for questions of the current round: accept=true for "yes" to the recommendation, value for the user’s own words, skip=true for "not sure". For multiple choice, join the chosen options with a newline. Pass deeper=true while the user is exploring more details. Returns the Blueprint diff and the next question.',
      inputSchema: AnswerRoundInputSchema.shape,
    },
    (args) => runTool(ctx, grillAnswerRound, args),
  );
