import type { ServiceContext } from '@go-ship/services';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerResources } from './resources';
import { registerTools } from './tools';

export const SERVER_INSTRUCTIONS = `Go Ship turns a product idea into a tool-optimized frontend implementation prompt.
Module 01 (Input): start_project with the user's message → analyze_project → show the short acknowledgment and offer two choices: "Refine my idea" or "Add more details". Never ask requirement questions during input. More details → add_message → analyze_project.
Module 02 (Grill Up, grill-me method): only after the user chooses to refine → refine_idea → grill_round. Show the round's questions numbered with their recommended answers; the user may answer all at once ("yes" accepts a recommendation). Submit with grill_answer_round, repeat until round.done, then show round.understanding and ask the user to confirm it.
Then recommend_tool → select_tool → generate_prompt. Never invent answers for the user; use skip=true when they are not sure.`;

export function createMcpServer(ctx: ServiceContext): McpServer {
  const server = new McpServer(
    { name: 'go-ship', version: '0.1.0' },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerTools(server, ctx);
  registerResources(server, ctx);
  return server;
}
