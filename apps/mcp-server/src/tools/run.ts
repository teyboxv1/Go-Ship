import { isDomainError, type ServiceContext } from '@go-ship/services';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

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
    const message = isDomainError(e)
      ? `${e.code}: ${e.message}`
      : `INTERNAL: ${(e as Error).message}`;
    return { isError: true, content: [{ type: 'text', text: message }] };
  }
}
