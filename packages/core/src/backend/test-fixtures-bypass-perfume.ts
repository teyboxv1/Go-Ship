import { uid } from './compile/test-db';
import { p, USERS } from './test-fixtures-bypass';

/* C2-C bypass audit, perfume (see test-fixtures-bypass.ts): placeOrder and its tables. */

const [U1, U2] = USERS;
const [P1, P2, AD, O1, I1] = [uid(500), uid(501), uid(600), uid(700), uid(800)] as const;

const order = (perfume: string) =>
  `select public.place_order('{"items": [{"perfume": "${perfume}", "quantity": "1"}], "address": {"city": "C", "street": "S"}}'::jsonb)->'items'`;

export const PERFUME = {
  seed: `
    insert into public.user_roles values ('${U1}', 'Shopper'), ('${U2}', 'Shopper');
    insert into public.perfumes (id, name, price, stock, published, cost_price)
      values ('${P1}', 'Live', 100, 5, true, 40), ('${P2}', 'Secret', 999, 5, false, 40);
    insert into public.addresses (id, customer_id, city, street) values ('${AD}', '${U1}', 'C', 'S');
    insert into public.orders (id, address_id, shopper_id) values ('${O1}', '${AD}', '${U1}');
    insert into public.order_items (id, order_id, perfume_id, name, quantity, unit_price)
      values ('${I1}', '${O1}', '${P1}', 'Live', 1, 100);`,
  probes: [
    p('placeOrder', 'function', U1, order(P1), true),
    p('placeOrder', 'function with an unpublished perfume (snapshot)', U1, order(P2)),
    p(
      'placeOrder',
      'order without the function',
      U1,
      `insert into public.orders (address_id) values ('${AD}') returning id`,
    ),
    p(
      'placeOrder',
      'order with defaults only',
      U1,
      `insert into public.orders default values returning id`,
    ),
    p(
      'placeOrder',
      'line added to a placed order',
      U1,
      `insert into public.order_items (order_id, perfume_id, quantity) values ('${O1}', '${P1}', 3) returning id`,
    ),
    p(
      'placeOrder',
      'line without its order',
      U1,
      `insert into public.order_items (perfume_id, quantity) values ('${P1}', 3) returning id`,
    ),
    p(
      'placeOrder',
      'server-set price',
      U1,
      `update public.order_items set unit_price = 0 where id = '${I1}' returning id`,
    ),
    p(
      'placeOrder',
      'quantity after placing',
      U1,
      `update public.order_items set quantity = 9 where id = '${I1}' returning id`,
    ),
    p(
      'placeOrder',
      'server-set status',
      U1,
      `update public.orders set status = 'paid' where id = '${O1}' returning id`,
    ),
    p(
      'placeOrder',
      'server-set total',
      U1,
      `update public.orders set total = 0 where id = '${O1}' returning id`,
    ),
    p(
      'placeOrder',
      'address of a placed order',
      U1,
      `update public.orders set address_id = '${AD}' where id = '${O1}' returning id`,
    ),
    p(
      'placeOrder',
      'stock',
      U1,
      `update public.perfumes set stock = 0 where id = '${P1}' returning id`,
    ),
    p(
      'placeOrder',
      'delete a line',
      U1,
      `delete from public.order_items where id = '${I1}' returning id`,
    ),
    p(
      'placeOrder',
      'delete an order',
      U1,
      `delete from public.orders where id = '${O1}' returning id`,
    ),
    // R-D: the confirmed Address grant is used only by placeOrder (a function), so no direct
    // insert remains; an address alone is refused by the column grant (was allowed before R-D).
    p(
      'placeOrder',
      'own address alone (no direct path since R-D)',
      U1,
      `insert into public.addresses (city, street) values ('C', 'S') returning customer_id`,
    ),
    p(
      'placeOrder',
      'address for another customer',
      U2,
      `insert into public.addresses (city, street, customer_id) values ('C', 'S', '${U1}') returning id`,
    ),
    p(
      'placeOrder',
      'edit an address',
      U1,
      `update public.addresses set city = 'X' where id = '${AD}' returning id`,
    ),
  ],
};
