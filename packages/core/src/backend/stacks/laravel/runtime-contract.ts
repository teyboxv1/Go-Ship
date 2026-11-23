import type { BackendContractContent } from '@go-ship/schemas';
import { camel } from '../../names';
import { runtimeContract } from '../typescript/runtime-contract';

/** Names PHP reserves (or Laravel already uses) that a model class must not take. */
const TAKEN = new Set(
  (
    'abstract and array as bool break callable case catch class clone const continue declare default ' +
    'die do echo else elseif empty enum eval exit extends false final finally float fn for foreach ' +
    'function global goto if implements include instanceof insteadof int interface isset iterable ' +
    'list match mixed model namespace never new null object or parent print private protected public ' +
    'readonly require return self static string switch throw trait true try unset use user var void ' +
    'while xor yield'
  ).split(' '),
);

/** The Eloquent model class of an entity (`MenuItem` → `MenuItem`, `User` → `UserRecord`). */
export function modelName(entity: string): string {
  const name = camel(entity).replace(/^./, (ch) => ch.toUpperCase());
  return TAKEN.has(name.toLowerCase()) ? `${name}Record` : name;
}

/**
 * The per-app data the Laravel runtime reads (`app/GoShip/contract.json`): the same own-server
 * runtime contract as the TypeScript stack, plus each entity's Eloquent model class.
 */
export function laravelContract(c: BackendContractContent) {
  const rc = runtimeContract(c);
  return {
    ...rc,
    entities: Object.fromEntries(
      Object.entries(rc.entities).map(([name, e]) => [
        name,
        { ...e, model: `App\\Models\\${modelName(name)}` },
      ]),
    ),
  };
}

export type LaravelContract = ReturnType<typeof laravelContract>;
