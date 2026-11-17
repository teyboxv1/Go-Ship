import type { BuildSpecContent, ContractEntity, ContractRole } from '@go-ship/schemas';

const fieldText = (e: ContractEntity) =>
  e.fields
    .filter((f) => f.name !== 'id')
    .map((f) =>
      f.type === 'ref'
        ? `${f.name}→${f.ref}`
        : f.type === 'enum'
          ? `${f.name}: ${(f.enumValues ?? []).join('|')}`
          : `${f.name} (${f.type})`,
    )
    .join(', ');

/**
 * Compact facts for the one AI call that drafts the contract: short lines, no prose, so the
 * prompt stays small (credit cost) and the AI reuses the exact names the code already chose.
 */
export function draftContext(
  entities: ContractEntity[],
  roles: ContractRole[],
  spec: BuildSpecContent,
) {
  return {
    entities: entities.map((e) => `${e.name}: ${fieldText(e)}`),
    roles: roles.map((r) => `${r.name} (${r.auth})`),
    rules: spec.rules.map(
      (r) => `${r.id} [${r.feature}] given ${r.given}; when ${r.when}; then ${r.then}`,
    ),
    actions: spec.screens.flatMap((s) =>
      s.actions.map((a) => `${s.name} (${s.roles.join('/') || 'all'}): ${a.label} → ${a.result}`),
    ),
  };
}
