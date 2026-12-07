import type { ServiceContext } from '@go-ship/services';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerResources } from './resources';
import { registerTools } from './tools';

export const SERVER_INSTRUCTIONS = `Go Ship turns a product idea into a tool-optimized frontend implementation prompt.
Module 01 (Input): start_project with the user's message → analyze_project → show the short acknowledgment and offer two choices: "Refine my idea" or "Add more details". Never ask requirement questions during input. More details → add_message → analyze_project.
Module 02 (Grill Up v1.1): only after the user chooses to refine → refine_idea → grill_round. Ask ONE question at a time with its suggested answers and recommendation; submit with grill_answer_round (multiple choice: options joined by a newline). Track round.topics (five critical topics) and round.readiness. Direct Blueprint changes go through edit_blueprint. When round.done and round.phase is "ready", say "Your Core Product Blueprint is Ready!" and offer Continue to Tech Stack (continue_to_tech_stack) or Explore More Details (grill_round with deeper=true, and deeper=true on answers). Never continue automatically.
Module 03 (Tech Grill): after continue_to_tech_stack → tech_state. Ask the 5 required questions one at a time (confirm prefilled answers; "not sure"/"recommend" is valid; never skip), then optional questions (skippable; tech_continue = "Continue with Recommendations"). In review, show each decision with its reason and Now/Future scope; the user accepts (tech_accept) or customizes (tech_customize). Design Direction: design_options → show the 3 options (style, colors, fonts, why) and let the user pick or tweak → choose_design (skipping keeps the recommended design). Then generate_prompt and export_project_files: give the user prompt.recommended first (phases = paste one phase at a time; full = the whole prompt) and mention prompt.warnings and prompt.specGaps. Build-check loop: after the user builds each phase, ask for their project folder path and call check_build (it reads the folder read-only on this computer). Show check.summary and the top findings with their file paths, then give check.fixPrompt to paste; repeat check_build until the phase passes, then the fixPrompt is the next phase. Use follow_up for the user's own fixes or changes.
Phase 2 (Backend): when the frontend phases are built and the user wants real data, call backend_plan: say "Your backend: <stack.label>" with stack.reasons (Go Ship picks the stack; only a technical user who asks may switch it with choose_backend_stack when stack.canChange), decisions in contract.blocked, and validation items marked judgment or failed. Permissions: call backend_decisions and ask the user each permission question in plain words (who, what, which rows and fields, what happens if they say nobody); record only their own answers with confirm_backend_decisions (never confirm for them; show warnings before broad access; a confirmed permission is not proof it is enforced or tested). Then generate_backend_prompt: if blocked is not empty, show the failed checks and stop; otherwise give the files and the backend phases one at a time (the last, deploy, is optional). After each backend phase, ask for the project folder and the full output of the stack's test command (stack.testCommand: "supabase test db", "npx vitest run tests" or Pest), then call check_backend with testOutput; show failed and not_verified items and give check.fixPrompt. Never treat a test as passed unless it ran.
If a tool answers AI_HOST_REQUIRED (host mode), follow its instructions: you produce the JSON, call provide_ai_result, then repeat the call. Never invent answers for the user; use skip=true when they are not sure.`;

export function createMcpServer(ctx: ServiceContext): McpServer {
  const server = new McpServer(
    { name: 'go-ship', version: '0.1.0' },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerTools(server, ctx);
  registerResources(server, ctx);
  return server;
}
