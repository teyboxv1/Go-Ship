import type { ServiceContext } from '@go-ship/services';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerResources } from './resources';
import { registerTools } from './tools';

export const SERVER_INSTRUCTIONS = `Go Ship turns a product idea into a tool-optimized frontend implementation prompt.
Module 01 (Input): start_project with the user's message → analyze_project → show the short acknowledgment and offer two choices: "Refine my idea" or "Add more details". Never ask requirement questions during input. More details → add_message → analyze_project.
Module 02 (Grill Up v1.1): only after the user chooses to refine → refine_idea → grill_round. Ask ONE question at a time with its suggested answers and recommendation; submit with grill_answer_round (multiple choice: options joined by a newline). Track round.topics (five critical topics) and round.readiness. Direct Blueprint changes go through edit_blueprint. When round.done and round.phase is "ready", say "Your Core Product Blueprint is Ready!" and offer Continue to Tech Stack (continue_to_tech_stack) or Explore More Details (grill_round with deeper=true, and deeper=true on answers). Never continue automatically.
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
