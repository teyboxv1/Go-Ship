import {
  backendDecisions,
  BackendDecisionsInputSchema,
  confirmBackendDecisions,
  ConfirmDecisionsInputSchema,
  previewBackendDecisions,
  type ServiceContext,
} from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

/** C2-E: read the permission decisions of the current backend revision (no AI, no change). */
export const registerBackendDecisions = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'backend_decisions',
    {
      title: 'Backend: permission decisions',
      description:
        'Phase 2, after backend_plan. Lists every permission of the current backend revision as a plain question: who (who), what (action), which rows (rows), which fields (fields), what happens if the user answers "nobody" (ifDenied), its state (needs-decision, confirmed, denied, unsupported with unsupportedReasons), its risks and the operations it affects. Also roles (how each role is given: only by the project owner, never by sign-up or by the user) and operations (per operation: access granted / default / held, confirmed, enforceable, security tests generated or why not, last test run, deployed database not verified). The impact of each decision lists the operations that allow (confirm), nobody (deny) or undo would change, and whether a held one waits for a permission or for a business rule no permission can lift: tell the user before they answer. Ask the user one entity group at a time, in their language. Never decide for them, never say confirmed means enforced or tested. Then call confirm_backend_decisions with revision and the exact grant, semantics and context values shown here.',
      inputSchema: BackendDecisionsInputSchema.shape,
    },
    (args) => runTool(ctx, backendDecisions, args),
  );

/** C2 remediation: what decisions would change, before the user makes them (nothing saved). */
export const registerPreviewBackendDecisions = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'preview_backend_decisions',
    {
      title: 'Backend: preview permission decisions',
      description:
        'Phase 2. Same input as confirm_backend_decisions; saves nothing. Returns changes: each operation whose access the decisions would change (before and after: granted, default or held), and for a held one heldFor (permission: a permission is missing or denied; rule: a business rule Go Ship does not enforce yet, which no permission can lift; other: a write Go Ship does not generate yet) with the reasons. backend_decisions already gives this for allow, nobody and undo (impact); use this tool for fewer fields (narrow) or several answers at once, and tell the user what would change before they decide.',
      inputSchema: ConfirmDecisionsInputSchema.shape,
    },
    (args) => runTool(ctx, previewBackendDecisions, args),
  );

/** C2-E: submit the user's decisions (same service and checks as the web app). */
export const registerConfirmBackendDecisions = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'confirm_backend_decisions',
    {
      title: 'Backend: confirm, narrow, deny or revoke permissions',
      description:
        'Phase 2. Records the USER\'S OWN answers to permission questions from backend_decisions — never answer for them, never confirm everything because it looks harmless. Each decision: grant, semantics and context exactly as backend_decisions returned them, and choice: confirm (allow exactly this), narrow (fields: the field names to keep, from narrowable), deny ("nobody": every operation that needs it is held) or revoke (undo an earlier decision; an operation once decided by permissions stays held, never back to the default rules). When needsAcknowledgement is true, first show the user the risks and set acknowledgeBroad only after they agree; when roleNewlyRequired is true, explain that accounts without the role (every new sign-up) lose this access until the owner gives them the role, and set acknowledgeRole only after they agree. revision is the revision you read: if the backend changed since, the call fails and you must read backend_decisions again. Returns the new revision, what changed (records), each operation before and after, and the updated decisions. A deployed app only changes when the user applies the new migrations (generate_backend_prompt).',
      inputSchema: ConfirmDecisionsInputSchema.shape,
    },
    (args) => runTool(ctx, confirmBackendDecisions, args),
  );
