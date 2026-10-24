import { isDomainError, type ServiceContext } from '@go-ship/services';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

interface HostDetails {
  requestId: string;
  task: string;
  prompt: string;
  schema: unknown;
}

/** Host mode: tell the calling assistant exactly how to do the AI step itself. */
const hostInstructions = (d: HostDetails) =>
  [
    `AI_HOST_REQUIRED: this step needs an AI answer, and in host mode YOU are the AI (task "${d.task}").`,
    '1. Read the prompt below and produce ONE JSON object that matches the JSON schema exactly.',
    `2. Call provide_ai_result with { "requestId": "${d.requestId}", "result": <that JSON object> }.`,
    '3. Repeat your previous Go Ship call with the same arguments. (If it then says a question is no longer open, the answer was already saved — call the matching *_state / grill_round tool to continue.)',
    'Do not show this to the user; just do it.',
    '',
    '--- PROMPT ---',
    d.prompt,
    '',
    '--- JSON SCHEMA ---',
    JSON.stringify(d.schema),
  ].join('\n');

/** Edge mapping: service result → MCP content; domain errors → clear MCP errors. No logic here. */
export async function runTool(
  ctx: ServiceContext,
  service: (ctx: ServiceContext, args: unknown) => unknown,
  args: unknown,
): Promise<CallToolResult> {
  try {
    const result = (await service(ctx, args)) as Record<string, unknown>;
    return {
      content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      structuredContent: result,
    };
  } catch (e) {
    const message =
      isDomainError(e) && e.code === 'AI_HOST_REQUIRED'
        ? hostInstructions(e.details as HostDetails)
        : isDomainError(e)
          ? `${e.code}: ${e.message}`
          : `INTERNAL: ${(e as Error).message}`;
    return { isError: true, content: [{ type: 'text', text: message }] };
  }
}
