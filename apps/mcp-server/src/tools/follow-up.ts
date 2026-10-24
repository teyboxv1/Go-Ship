import { createFollowUp, type ServiceContext } from '@go-ship/services';
import { FollowUpInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerFollowUp = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'follow_up',
    {
      title: 'Iterate: follow-up prompt',
      description:
        'After the user built the first version: pass what is wrong or should change (their words, verbatim) and get ONE targeted follow-up prompt (Context / What to do / Do not change / Done when) for their AI coding tool. kind: auto | bug | change | feature. New features are added to the Product Blueprint.',
      inputSchema: FollowUpInputSchema.shape,
    },
    (args) => runTool(ctx, createFollowUp, args),
  );
