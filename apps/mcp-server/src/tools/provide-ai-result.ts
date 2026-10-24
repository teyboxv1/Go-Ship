import { provideAiResult, type ServiceContext } from '@go-ship/services';
import { ProvideAiResultInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerProvideAiResult = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'provide_ai_result',
    {
      title: 'Host mode: provide an AI answer',
      description:
        'Host mode only. When a Go Ship tool answers AI_HOST_REQUIRED, produce the JSON it asks for, send it here with its requestId, then repeat that tool call.',
      inputSchema: ProvideAiResultInputSchema.shape,
    },
    (args) => runTool(ctx, provideAiResult, args),
  );
