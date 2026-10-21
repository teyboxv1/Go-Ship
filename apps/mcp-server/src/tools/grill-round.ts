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
        'Stage 2 (grill-me). Get the current round: the questions answerable now, each with a recommended answer worded so "yes" accepts it. Show them numbered (Q1, Q2…) and let the user answer all at once. round.done=true means shared understanding reached — show round.understanding for confirmation. deeper=true asks more.',
      inputSchema: NextQuestionInputSchema.shape,
    },
    (args) => runTool(ctx, grillCurrentRound, args),
  );
