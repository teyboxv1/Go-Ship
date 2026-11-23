import type {
  BackendTarget,
  CapabilityProfile,
  Language,
  StackRules,
  TechDecision,
  TechState,
  ToolProfile,
} from '@go-ship/schemas';
import { selectStack } from '../backend/select-stack';
import type { Reason } from './stack-extras';

export interface BackendChoiceInput {
  caps: CapabilityProfile;
  rules: StackRules;
  language: Language;
  available: BackendTarget[];
}

/**
 * The Tech Stack step's backend line (ADR 003): the stack Go Ship will build and why, in the
 * user's language. Without stack inputs (older callers) it keeps the generic managed-backend line.
 */
export function backendDecision(i: {
  needsBackend: boolean;
  cheap: boolean;
  tool: ToolProfile;
  /** Tech state with the user's own choices plus this run's frontend decision (decides the TS variant). */
  state: TechState;
  backend?: BackendChoiceInput;
  r: Reason;
  ch: Reason;
}): Omit<TechDecision, 'source'> {
  const { r, ch } = i;
  const picked =
    i.needsBackend && i.backend ? selectStack({ ...i.backend, tool: i.tool, tech: i.state }) : null;
  if (picked && picked.target !== 'none')
    return {
      area: 'backend',
      choice: i.backend!.rules.reasons[i.backend!.language].labels[picked.target].replace(
        '{tool}',
        i.tool.name,
      ),
      scope: 'future',
      reason: [...picked.reasons, i.cheap && picked.target === 'supabase' ? r('backend.free') : '']
        .filter(Boolean)
        .join(' '),
    };
  if (i.needsBackend)
    return {
      area: 'backend',
      choice: ch('backend.baas'),
      scope: 'future',
      reason: [r('backend.baas'), i.cheap ? r('backend.free') : ''].filter(Boolean).join(' '),
    };
  return { area: 'backend', choice: ch('backend.none'), scope: 'now', reason: r('backend.none') };
}
