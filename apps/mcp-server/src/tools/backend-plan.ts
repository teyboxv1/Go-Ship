import { planBackend, PlanBackendInputSchema, type ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerBackendPlan = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'backend_plan',
    {
      title: 'Backend: plan',
      description:
        'Phase 2. Plan the real backend for the user\'s app (after the frontend prompt). Go Ship picks the stack itself (users never choose frameworks): Supabase, an own TypeScript server (Next.js or Hono + Postgres), an own Laravel server (+ Postgres), the tool\'s built-in database, or none. Returns contract (tables, roles, access rules, operations, status flows, every business rule with how it is enforced and tested, and the 12 validation checks) and stack: label, variant, the plain reasons, blocked items, testCommand (supabase test db / npx vitest run tests / ./vendor/bin/pest) and, for technical users, options + canChange. Show "Your backend: <stack.label>" and stack.reasons first, then contract.blocked (decisions the user must make) and validation items with status judgment or failed. Also show sqlValidation (Supabase: the migration and pgTAP ran on a throwaway local Postgres; validated / failed with the failing checks / not_validated — never call not_validated a pass) and, when present, securityUpdate (an app already built from an earlier revision keeps its old access until the user applies the security update in the pack). Only when stack.canChange and the user asks, use choose_backend_stack. Cached: repeat calls cost nothing until the product changes.',
      inputSchema: PlanBackendInputSchema.shape,
    },
    (args) => runTool(ctx, planBackend, args),
  );
