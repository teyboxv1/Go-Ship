import type {
  BackendCheck,
  BackendContract,
  BackendDecisionsView,
  DecisionPreview,
  DecisionRecord,
  OperationVerification,
  PermissionDecisionInput,
  BlockedCapability,
  ValidationFinding,
} from '@go-ship/schemas';
import { download, request } from './http';

export type StackId = 'supabase' | 'typescript' | 'laravel';

/** The chosen backend stack in plain words (core `StackInfo`). */
export interface StackView {
  target: BackendContract['target'];
  label: string;
  variant?: 'next' | 'hono';
  reasons: string[];
  blocked: BlockedCapability[];
  testCommand: string;
  options: { target: BackendContract['target']; label: string }[];
  canChange: boolean;
}

export interface BackendPackView {
  stack: StackView;
  phases: { id: string; title: string; summary: string; markdown: string }[];
  files: { path: string; content: string }[];
  blocked: ValidationFinding[];
  /** Actions Go Ship held back (C0): not built, each with its plain explanation. */
  held: ValidationFinding[];
  apiProblems: string[];
  /** Earlier revisions had access this one does not: a deployed app needs the update (C0). */
  securityUpdate?: SecurityUpdateView | null;
  /** V1: each critical rule's status (core `ruleStatuses`). */
  ruleStatus?: RuleStatusView[];
}

/** V1: who enforces a critical rule, and what the user's own runs reported (core `RuleStatus`). */
export interface RuleStatusView {
  id: string;
  statement: string;
  state:
    | 'enforced'
    | 'enforced_untested'
    | 'requires_implementation'
    | 'implemented_not_verified'
    | 'reported'
    | 'failed'
    | 'blocked';
  detail: string;
}

export interface SecurityUpdateView {
  fromRevisions: number[];
  changes: string[];
  removedFunctions: string[];
  held: string[];
  files: string[];
}

export interface BackendView {
  contract: BackendContract | null;
  pack: BackendPackView | null;
}

/** C2-E: the result of a decision submission (the new state, and each operation before it). */
export interface DecisionsResult extends BackendDecisionsView {
  changed: boolean;
  records: DecisionRecord[];
  before: OperationVerification[];
}

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}/backend`;

/** Phase 2 backend: plan (AI when stale), read the last plan, download the ZIP. */
export const backendApi = {
  latest: (id: string) => request<BackendView>(base(id)),
  plan: (id: string) => request<BackendView>(base(id), { method: 'POST' }),
  download: (id: string) => download(`${base(id)}/download`),
  chooseStack: (id: string, stack: StackId) =>
    request<{ stack: StackId }>(`${base(id)}/stack`, {
      method: 'POST',
      body: JSON.stringify({ stack }),
    }),
  decisions: (id: string) => request<BackendDecisionsView>(`${base(id)}/decisions`),
  decide: (id: string, revision: number, decisions: PermissionDecisionInput[]) =>
    request<DecisionsResult>(`${base(id)}/decisions`, {
      method: 'POST',
      body: JSON.stringify({ revision, decisions }),
    }),
  previewDecisions: (id: string, revision: number, decisions: PermissionDecisionInput[]) =>
    request<DecisionPreview>(`${base(id)}/decisions/preview`, {
      method: 'POST',
      body: JSON.stringify({ revision, decisions }),
    }),
  /** The roles every new account gets (the owner read what they allow). */
  setSignUpRoles: (id: string, revision: number, roles: string[]) =>
    request<BackendDecisionsView & { changed: boolean }>(`${base(id)}/sign-up-roles`, {
      method: 'POST',
      body: JSON.stringify({ revision, roles, acknowledge: true }),
    }),
  checks: (id: string) =>
    request<{ checks: BackendCheck[]; lastPassedPhase: number }>(
      `/api/projects/${encodeURIComponent(id)}/backend-checks`,
    ),
};
