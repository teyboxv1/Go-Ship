import type {
  Architecture,
  Blueprint,
  BuildSpecContent,
  DesignSystem,
  Finding,
  ProjectSnapshot,
  TechState,
} from '@go-ship/schemas';
import type { ProjectTraits } from '../prompt/rules';
import type { DetectedRoute } from './routes';

export type PhaseKind = 'foundation' | 'journey' | 'features' | 'polish' | 'other';

export interface PhaseInfo {
  number: number;
  total: number;
  title: string;
  kind: PhaseKind;
  /** The phase prompt (its "Done when" list is checked). */
  markdown: string;
}

export interface CheckContext {
  snapshot: ProjectSnapshot;
  blueprint: Blueprint;
  tech: TechState | null;
  design: DesignSystem | null;
  phase: PhaseInfo;
  routes: DetectedRoute[];
  vocab: Set<string>;
  traits: ProjectTraits;
  /** Step B spec: exact screen routes, when available. */
  spec: BuildSpecContent | null;
  /** Folder structure the prompt asked for (null = none, e.g. Base44). */
  architecture: Architecture | null;
  /** A real backend is planned (Phase 2): backend packages are expected. */
  backendPlanned: boolean;
}

export type Draft = Omit<Finding, 'id' | 'source'>;

export const phaseKind = (title: string): PhaseKind =>
  /^foundation/i.test(title)
    ? 'foundation'
    : /^journey/i.test(title)
      ? 'journey'
      : /^complete the features/i.test(title)
        ? 'features'
        : /^states/i.test(title)
          ? 'polish'
          : 'other';

/** Later phases also re-check what earlier phases built. */
export const reached = (p: PhaseInfo, kind: PhaseKind) => {
  const order: PhaseKind[] = ['foundation', 'journey', 'features', 'polish'];
  return p.kind === 'other' || order.indexOf(p.kind) >= order.indexOf(kind);
};
