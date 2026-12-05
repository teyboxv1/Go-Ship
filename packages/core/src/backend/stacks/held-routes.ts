import type { BackendContractContent } from '@go-ship/schemas';
import { opRoute } from '../api/routes';
import type { BackendFile } from '../compile';
import { heldOperations } from '../validate/holds';

/*
 * Held operations are not generated (C0 task 5b). The own-server stacks also ship the routes they
 * WOULD have had, so the generated test suite can prove no route serves them: a held action that
 * comes back (a hand-written route, an old runtime) fails the suite.
 */

export interface HeldRoute {
  id: string;
  method: 'GET' | 'POST';
  path: string;
}

export const HELD_ROUTES_PATH = 'goship/held-routes.json';

export function heldRoutes(c: BackendContractContent): HeldRoute[] {
  const held = heldOperations(c);
  return c.operations
    .filter((o) => held.has(o.id) && o.transport === 'http')
    .map((o) => {
      const r = opRoute(c, o);
      return { id: o.id, method: r.method, path: r.path };
    });
}

export const heldRoutesFile = (c: BackendContractContent): BackendFile => ({
  path: HELD_ROUTES_PATH,
  content: JSON.stringify(heldRoutes(c), null, 2) + '\n',
});
