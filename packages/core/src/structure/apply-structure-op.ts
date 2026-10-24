import type { Blueprint, Journey, Module, StructureOp } from '@go-ship/schemas';
import type { IdGenerator } from '../shared/deps';
import { DomainError } from '../shared/result';

const move = <T>(xs: T[], i: number, delta: number): T[] => {
  const j = Math.max(0, Math.min(xs.length - 1, i + delta));
  const out = [...xs];
  const [x] = out.splice(i, 1);
  out.splice(j, 0, x!);
  return out;
};

function findModule(bp: Blueprint, id: string): Module {
  const m = bp.modules.find((x) => x.id === id);
  if (!m) throw new DomainError('NOT_FOUND', `Unknown module ${id}`);
  return m;
}

function findJourney(bp: Blueprint, id: string): Journey {
  const j = bp.journeys.find((x) => x.id === id);
  if (!j) throw new DomainError('NOT_FOUND', `Unknown journey ${id}`);
  return j;
}

/** A user edit makes the module/journey theirs: confirmed, never replaced by regeneration (FR-08/10). */
const own = <T extends { status: string }>(x: T): T => ({ ...x, status: 'confirmed' });

/** Applies one direct Blueprint edit to modules/journeys. Returns the touched id. */
function applyOne(bp: Blueprint, op: StructureOp, ids: IdGenerator): string {
  switch (op.op) {
    case 'module.add': {
      const id = ids.next('mod');
      bp.modules.push({ id, name: op.name, source: 'user', status: 'confirmed', featureIds: [] });
      return id;
    }
    case 'module.rename':
    case 'module.confirm': {
      const m = findModule(bp, op.moduleId);
      bp.modules = bp.modules.map((x) =>
        x.id === m.id ? own(op.op === 'module.rename' ? { ...x, name: op.name } : x) : x,
      );
      return m.id;
    }
    case 'module.confirmAll':
      bp.modules = bp.modules.map(own);
      bp.journeys = bp.journeys.map(own);
      return 'structure';
    case 'module.remove':
      findModule(bp, op.moduleId);
      bp.modules = bp.modules.filter((x) => x.id !== op.moduleId);
      return op.moduleId;
    case 'module.move':
      bp.modules = move(bp.modules, bp.modules.indexOf(findModule(bp, op.moduleId)), op.delta);
      return op.moduleId;
    case 'feature.assign': {
      if (!bp.coreFeatures.some((f) => f.id === op.featureId))
        throw new DomainError('NOT_FOUND', `Unknown feature ${op.featureId}`);
      if (op.moduleId) findModule(bp, op.moduleId);
      bp.modules = bp.modules.map((m) => {
        const without = m.featureIds.filter((f) => f !== op.featureId);
        return m.id === op.moduleId
          ? own({ ...m, featureIds: [...without, op.featureId] })
          : { ...m, featureIds: without };
      });
      return op.featureId;
    }
    case 'journey.add': {
      const id = ids.next('jrn');
      bp.journeys.push({ id, role: op.role, source: 'user', status: 'confirmed', steps: [] });
      return id;
    }
    case 'journey.remove':
      findJourney(bp, op.journeyId);
      bp.journeys = bp.journeys.filter((j) => j.id !== op.journeyId);
      return op.journeyId;
    case 'journey.confirm':
      findJourney(bp, op.journeyId);
      bp.journeys = bp.journeys.map((j) =>
        j.id === op.journeyId ? { ...own(j), steps: j.steps.map(own) } : j,
      );
      return op.journeyId;
    default:
      return applyStepOp(bp, op, ids);
  }
}

type StepOp = Extract<StructureOp, { op: `step.${string}` }>;

function applyStepOp(bp: Blueprint, op: StepOp, ids: IdGenerator): string {
  const j = findJourney(bp, op.journeyId);
  let steps = [...j.steps];
  let touched: string;
  if (op.op === 'step.add') {
    touched = ids.next('step');
    const at = op.afterStepId ? steps.findIndex((s) => s.id === op.afterStepId) + 1 : steps.length;
    steps.splice(at > 0 ? at : steps.length, 0, {
      id: touched,
      label: op.label,
      source: 'user',
      status: 'confirmed',
    });
  } else {
    const i = steps.findIndex((s) => s.id === op.stepId);
    if (i < 0) throw new DomainError('NOT_FOUND', `Unknown step ${op.stepId}`);
    touched = op.stepId;
    if (op.op === 'step.edit') steps[i] = { ...steps[i]!, label: op.label, status: 'confirmed' };
    if (op.op === 'step.remove') steps = steps.filter((s) => s.id !== op.stepId);
    if (op.op === 'step.move') steps = move(steps, i, op.delta);
  }
  bp.journeys = bp.journeys.map((x) => (x.id === j.id ? own({ ...x, steps }) : x));
  return touched;
}

/** Applies Live Blueprint edits to modules and journeys immutably (new version). */
export function applyStructureOps(
  bp: Blueprint,
  ops: StructureOp[],
  ids: IdGenerator,
): { blueprint: Blueprint; changedIds: string[] } {
  const next = structuredClone(bp);
  const changedIds = ops.map((op) => applyOne(next, op, ids));
  next.version = bp.version + 1;
  return { blueprint: next, changedIds };
}
