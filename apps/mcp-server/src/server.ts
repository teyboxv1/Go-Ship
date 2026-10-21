import type { ServiceContext } from '@go-ship/services';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerResources } from './resources';
import { registerTools } from './tools';

export const SERVER_INSTRUCTIONS = `Go Ship turns a product idea into a tool-optimized frontend implementation prompt.
Flow: create_project → extract_blueprint → show the Blueprint and ask the user to confirm/correct inferred items → confirm_blueprint (finalize=true) → loop grill_next_question / grill_answer, asking ONE question at a time and offering the recommended answer (grill_edit_answer to change a past answer) → recommend_tool → select_tool → generate_prompt.
Never invent answers for the user; use skip=true when they are not sure.`;

export function createMcpServer(ctx: ServiceContext): McpServer {
  const server = new McpServer(
    { name: 'go-ship', version: '0.1.0' },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerTools(server, ctx);
  registerResources(server, ctx);
  return server;
}
