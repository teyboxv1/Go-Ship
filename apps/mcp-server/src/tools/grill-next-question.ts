import { grillNextQuestion, type ServiceContext } from '@go-ship/services';
import { NextQuestionInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGrillNextQuestion = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'grill_next_question',
    {
      title: 'Grill Up: next question',
      description:
        'Stage 2. Get the next Grill Up question. Order: conflicts to resolve → AI assumptions to confirm → coverage questions (tailored to the project, with a recommended answer) → follow-ups on open questions. Ask the user ONE question at a time. question=null means done; pass deeper=true to keep going.',
      inputSchema: NextQuestionInputSchema.shape,
    },
    (args) => runTool(ctx, grillNextQuestion, args),
  );
