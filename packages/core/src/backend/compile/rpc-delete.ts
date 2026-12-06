import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { deny, rowGuard } from './rpc-guards';
import { q } from './sql';

/**
 * The body of a delete function (C1: only for an operation whose declared effect is delete): the
 * row goes only if the caller's delete rule covers it; otherwise "not found or not yours".
 */
export function deleteBody(
  c: BackendContractContent,
  e: ContractEntity,
  op: Operation,
  locks: string[],
  todos: string[],
) {
  return {
    kind: 'delete' as const,
    complete: true,
    inputs: [],
    lines: [
      ...locks,
      `  delete from public.${q(e.table)}`,
      `   where id = (payload->>'id')::uuid and (${rowGuard(c, e, op.roles, 'delete')})`,
      `   returning to_jsonb(${q(e.table)}.*) into result;`,
      `  if result is null then`,
      ...deny(`Not found or not yours`),
      `  end if;`,
      ...todos,
    ],
  };
}
