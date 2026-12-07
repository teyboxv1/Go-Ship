import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { inputColumns } from '../compile/rpc-parts';

type C = BackendContractContent;

/** References a function's payload sets: on its main row and on its nested rows. */
export function functionRefs(c: C, op: Operation) {
  const parts = [
    { entity: op.entities[0] ?? '', input: op.input },
    ...op.nested.map((n) => ({ entity: n.entity, input: n.input })),
  ];
  return parts.flatMap((p) => {
    const e = c.entities.find((x) => x.name === p.entity);
    return e
      ? inputColumns(e, { input: p.input })
          .filter((i) => i.field.type === 'ref' && i.field.ref)
          .map((i) => ({ entity: e.name, column: i.field.column, target: i.field.ref! }))
      : [];
  });
}
