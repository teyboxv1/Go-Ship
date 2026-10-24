import { grillCurrentRound, type ServiceContext } from '@go-ship/services';
import { NextQuestionInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGrillRound = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'grill_round',
    {
      title: 'Grill Up: current round',
      description:
        'Stage 2. Get the current Grill Up question (ONE at a time) with suggested answers and a recommendation; ask it, then send the answer with grill_answer_round. round.topics shows the five critical topics (covered / partial / missing / conflicting); round.readiness says if the core Blueprint is ready. When round.done and round.phase="ready", tell the user "Your Core Product Blueprint is Ready!" and offer Continue to Tech Stack or Explore More Details (deeper=true, user-controlled).',
      inputSchema: NextQuestionInputSchema.shape,
    },
    (args) => runTool(ctx, grillCurrentRound, args),
  );
