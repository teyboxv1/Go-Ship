import type { BackendContractContent } from '@go-ship/schemas';
import { camel } from '../names';
import { runtimeContract } from '../stacks/typescript/runtime-contract';
import type { PlannedCase } from './cases';
import { NEEDS_RULES, NO_DB, NO_ROUTE, NO_TEST, TODO_RULE } from './reasons';
import {
  forgedColumn,
  forgeableOwner,
  moveShapes,
  openRead,
  ownMove,
  ownRowsOnly,
  shopLink,
  tenantKey,
} from './runtime-shapes';

/*
 * C2-D: the generated TypeScript / Laravel tests that check a security case, named as the test
 * runner reports them (`<operation> > <test>`; Pest prefixes "it "). Only tests whose own
 * assertions decide the case are listed; a case no generated test decides gets a reason (it is
 * reported unsupported on that stack, never counted as verified).
 */

type C = BackendContractContent;
type Rt = ReturnType<typeof runtimeContract>;
type RtOp = Rt['operations'][number];

export { NEEDS_RULES, NO_DB, NO_ROUTE, NO_TEST, TODO_RULE };

/** Required columns a create (or its lines) does not fill: its test is a todo until the rule is written. */
function unfilled(rt: Rt, op: RtOp) {
  const missing = (entity: string, inputs: { column: string }[], linked: string[]) => {
    const e = rt.entities[entity]!;
    const filled = new Set([...inputs.map((i) => i.column), ...linked]);
    return e.columns.filter(
      (x) =>
        !x.nullable &&
        !x.derived &&
        !x.snapshotOf &&
        x.column !== 'id' &&
        x.column !== e.ownerColumn &&
        !filled.has(x.column) &&
        x.type !== 'bool' &&
        !(x.type === 'enum' && x.enumValues?.length),
    );
  };
  return [
    ...missing(
      op.entity,
      op.inputs,
      op.nested.filter((n) => n.link === 'parent').map((n) => n.column),
    ),
    ...op.nested.flatMap((n) => missing(n.entity, n.inputs, n.link === 'child' ? [n.column] : [])),
  ];
}

/** The runtime test names (without the runner's prefix) that decide one case, or a reason. */
export function runtimeTests(c: C, k: PlannedCase): string[] | string {
  const rt = runtimeContract(c);
  if (k.kind === 'held') return [`${k.operation} is held: no route serves it (404)`];
  if (k.kind.startsWith('fn-') || k.kind === 'direct-table' || k.kind === 'direct-rpc')
    return NO_DB;
  const op = rt.operations.find((o) => o.id === k.operation);
  if (!op) return NO_ROUTE;
  const e = rt.entities[op.entity]!;
  const staffOnly = op.checkRoles;
  const owned = e.owner === 'self' || e.owner === 'relation';
  // C2 remediation: shop rows (by their own column or id), and shop rows reached through a link.
  const shopKey = tenantKey(e);
  const viaLink = !!e.tenantSql && !shopKey;
  const isolation = "another shop's user never sees or changes its rows";
  const linkedShop = "a shop's users see its rows, another shop's users never do";
  const ownerMove = "the owner makes the move; another shop's user cannot";
  const selfMove = op.kind === 'transition' && !staffOnly && e.owner === 'self';
  const shopRead = op.kind === 'list' || op.kind === 'update';
  const ownRows = rt.policies.some(
    (p) => p.entity === op.entity && p.action === 'read' && p.condition === 'own',
  );
  const roleOwnList =
    op.kind === 'list' && owned && staffOnly && !e.tenantSql && ownRows && ownRowsOnly(rt, op);
  const ownList = "a role holder sees its own rows, never another user's";
  const todo = op.kind === 'create' && unfilled(rt, op).length > 0;
  const { move, frozen, sameShopCreate, peerMove } = moveShapes(rt, op);
  const moveOnly = 'a move sets only its own field, and never from the request';
  const named = (...names: (string | false)[]) => {
    const list = names.filter((x): x is string => !!x).map((x) => `${op.id} > ${x}`);
    return list.length ? list : NO_TEST;
  };
  if (op.requires?.length) return `${op.id} ${NEEDS_RULES}`;
  if (todo) return `${op.id} ${TODO_RULE}`;
  switch (k.kind) {
    case 'allowed':
      if (op.kind === 'create') return named('creates a row for an allowed caller (201)');
      if (op.kind === 'list')
        return named(
          op.exposure === 'public' && 'lets guests browse (200)',
          owned && !staffOnly && "a user never sees another user's rows",
          !!shopKey && isolation,
          viaLink && linkedShop,
          roleOwnList && ownList,
        );
      if (op.kind === 'update' && owned && !staffOnly)
        return named('updates only your own rows (others get 404)', !!shopKey && isolation);
      if (op.kind === 'update' && shopKey) return named(isolation);
      if (selfMove) return named(ownerMove);
      if (op.kind === 'transition' && staffOnly)
        return named(!ownMove(rt, op) && 'lets staff make the move, and refuses others (403)');
      return named();
    case 'signed-out':
      return named(
        op.exposure === 'authenticated' && 'refuses guests (401)',
        op.kind === 'list' &&
          op.exposure === 'public' &&
          k.expect === 'allow' &&
          openRead(rt, op, 'anon') &&
          'guests see the rows open to guests',
      );
    case 'no-role':
      if (op.kind === 'create' && staffOnly) return named('refuses users without the role (403)');
      if ((op.kind === 'update' || op.kind === 'list') && staffOnly && k.expect === 'deny')
        return named('refuses users without the role (403)');
      if (op.kind === 'list' && !staffOnly && k.expect === 'allow' && openRead(rt, op, 'signed-in'))
        return named('a signed-in user without a role sees the rows open to every user');
      if (op.kind === 'transition' && staffOnly)
        return named(
          ownMove(rt, op)
            ? 'refuses moves by someone who may not make them'
            : 'lets staff make the move, and refuses others (403)',
        );
      return named();
    case 'other-owner':
      if (roleOwnList && k.expect === 'deny') return named(ownList);
      if (forgeableOwner(op, e) && k.expect === 'deny')
        return named('never creates a row owned by another user');
      if (op.kind === 'list' && viaLink && k.expect === 'allow') return named(linkedShop);
      if (op.kind === 'transition' && staffOnly && ownMove(rt, op) && k.expect === 'deny')
        return named('a role holder who is not on the row cannot make the move');
      if (staffOnly) return named();
      if (op.kind === 'list' && owned) return named("a user never sees another user's rows");
      if (op.kind === 'update' && owned)
        return named('updates only your own rows (others get 404)');
      if (op.kind === 'create' && e.owner === 'relation')
        return named("cannot add to another user's record (403)");
      if (op.kind === 'transition') return named('refuses moves by someone who may not make them');
      return named();
    case 'other-tenant': {
      if (k.expect !== 'deny') return named();
      const into = op.kind === 'create' ? shopLink(rt, op) : null;
      return named(
        !!shopKey && shopRead && isolation,
        viaLink && op.kind === 'list' && linkedShop,
        !!into && `refuses rows in another shop (${into.key})`,
        selfMove && ownerMove,
      );
    }
    case 'same-tenant-other-owner':
      if (k.expect !== 'allow') return named();
      return named(
        viaLink && op.kind === 'list' && linkedShop,
        sameShopCreate && "a shop's user may use rows another user of the shop added",
        peerMove && 'another user of the shop may make the move',
      );
    case 'field-write': {
      const parent = op.nested.find((n) => n.link === 'parent' && n.column === k.column);
      return named(
        frozen(k.column) && moveOnly,
        op.kind === 'create' && !!parent && `never takes ${parent.key} from the request`,
      );
    }
    case 'field-read': {
      const kept = e.columns.filter((x) => x.staffOnly);
      const reader =
        op.kind === 'list' &&
        kept.some((x) => x.column === k.column) &&
        (openRead(rt, op, 'anon') ||
          (!staffOnly && openRead(rt, op, 'signed-in')) ||
          (e.owner === 'self' &&
            rt.policies.some(
              (p) => p.entity === op.entity && p.action === 'read' && p.condition === 'own',
            )));
      return named(
        reader && `never shows columns kept from callers (${kept.map((x) => x.name).join(', ')})`,
      );
    }
    case 'server-field': {
      const forged = forgedColumn(rt, op);
      if (move && move.field === k.column)
        return named(
          forged?.column === k.column && `never takes fields only the server sets (${forged.name})`,
          moveOnly,
        );
      if (forged)
        return named(
          forged.column === k.column && `never takes fields only the server sets (${forged.name})`,
        );
      const col = e.columns.find(
        (x) => x.serverOnly && x.column !== 'id' && !op.inputs.some((i) => i.column === x.column),
      );
      return named(
        op.kind === 'create' && !!col && `refuses fields only the server sets (${col.name})`,
      );
    }
    case 'invalid-link': {
      // A row written with the operation (its delivery address) is never an existing one.
      const parent = op.nested.find((n) => n.link === 'parent' && n.column === k.link?.column);
      if (op.kind === 'create' && parent && k.entity === op.entity)
        return named(`never links ${parent.key} to another user's row`);
      if (frozen(k.link?.column)) return named(moveOnly);
      const key = [...op.inputs, ...op.nested.flatMap((n) => n.inputs)].find(
        (i) => i.column === k.link?.column,
      )?.key;
      return named(
        op.kind === 'create' &&
          !!key &&
          `refuses links to ${k.link!.target} rows the caller may not see (${key ?? camel(k.link!.column)})`,
      );
    }
    default:
      return named();
  }
}
