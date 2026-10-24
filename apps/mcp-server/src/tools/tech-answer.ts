import { techAnswer, type ServiceContext } from '@go-ship/services';
import { TechAnswerInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerTechAnswer = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'tech_answer',
    {
      title: 'Tech Grill: answer a question',
      description:
        'Stage 3. Answer the current question with an option value (multi: values joined by newline) or free text in detail (Other, preferred technologies, existing codebase). Mandatory questions accept "not-sure"/"recommend" but never skip. skip=true only for optional questions. Also used to edit a past answer (any change needs re-confirmation).',
      inputSchema: TechAnswerInputSchema.shape,
    },
    (args) => runTool(ctx, techAnswer, args),
  );
