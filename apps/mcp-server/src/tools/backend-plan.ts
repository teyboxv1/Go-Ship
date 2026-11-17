import { planBackend, PlanBackendInputSchema, type ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerBackendPlan = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'backend_plan',
    {
      title: 'Backend: plan',
      description:
        "Phase 2. Plan the real backend for the user's app (after the frontend prompt): where it lives (Supabase, own API, the tool's built-in database, or none) and why, the Backend Contract (tables, roles, access rules, operations, status flows, every business rule with how it is enforced and tested) and the 12 validation checks. Show contract.target and contract.reasons first, then contract.blocked (decisions the user must make) and validation items with status judgment or failed. Cached: repeat calls cost nothing until the product changes.",
      inputSchema: PlanBackendInputSchema.shape,
    },
    (args) => runTool(ctx, planBackend, args),
  );
