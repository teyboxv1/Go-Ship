import { generatePrompt, GeneratePromptInputSchema, type ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGeneratePrompt = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'generate_prompt',
    {
      title: 'Generate frontend prompt',
      description:
        'Stage 4. Generate the tool-optimized frontend implementation prompt (markdown) plus a coverage report of Blueprint items included.',
      inputSchema: GeneratePromptInputSchema.shape,
    },
    (args) => runTool(ctx, generatePrompt, args),
  );
