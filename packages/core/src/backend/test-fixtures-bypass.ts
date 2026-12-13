import { uid } from './compile/test-db';

/*
 * C2-C RPC / direct-table bypass audit (tests only): for each executable database-function
 * operation of the confirmed-grant fixtures, the function call and the equivalent direct table
 * INSERT / UPDATE / DELETE by the same signed-in user. `ok` probes are the positive controls
 * (the function, and the table writes other operations legitimately share).
 */

export const USERS = [uid(1), uid(2), uid(3), uid(4), uid(5)] as const;
const [U1, U2, U3, U4, U5] = USERS;
const [B1, A1, S1, S2, L1, L2] = [
  uid(100),
  uid(200),
  uid(300),
  uid(301),
  uid(400),
  uid(401),
] as const;

/** Supabase gives the API roles every privilege on new tables; the migration must take back. */
export const SUPABASE_DEFAULTS = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`;

export interface Probe {
  op: string;
  name: string;
  who: string | null;
  sql: string;
  ok: boolean;
}

export const p = (
  op: string,
  name: string,
  who: string | null,
  sql: string,
  ok = false,
): Probe => ({
  op,
  name,
  who,
  sql,
  ok,
});

const slot = (from: string, to: string) => `'${B1}', '2030-01-0${from}Z', '2030-01-0${to}Z'`;
const book = (cols = '', vals = '', at = slot('2T10:00', '2T11:00')) =>
  `insert into public.appointments (barber_id, starts_at, ends_at${cols}) values (${at}${vals}) returning status, customer_id`;
const listing = (cols = '', vals = '', store = S1) =>
  `insert into public.listings (store_id, title, price${cols}) values ('${store}', 'x', 1${vals}) returning status`;
const setListing = (set: string, id = L1) =>
  `update public.listings set ${set} where id = '${id}' returning id`;
export const BARBER = {
  seed: `
    insert into public.user_roles values ('${U1}', 'Customer'), ('${U2}', 'Customer'), ('${U4}', 'Barber');
    insert into public.barbers (id, name) values ('${B1}', 'Sam');
    insert into public.appointments (id, barber_id, starts_at, ends_at, status, customer_id)
      values ('${A1}', ${slot('1T09:00', '1T10:00')}, 'pending', '${U1}');`,
  probes: [
    p(
      'createAppointment',
      'function',
      U2,
      `select public.create_appointment('{"barber": "${B1}", "startsAt": "2030-01-02T10:00Z", "endsAt": "2030-01-02T11:00Z"}'::jsonb)`,
      true,
    ),
    // R-D: createAppointment is a function; its table takes no direct insert (allowed before R-D).
    p('createAppointment', 'table insert as the function would', U2, book()),
    p('createAppointment', 'server-set status', U2, book(', status', ", 'confirmed'")),
    p('createAppointment', 'for another customer', U2, book(', customer_id', `, '${U1}'`)),
    p(
      'createAppointment',
      'overlapping slot (invariant)',
      U2,
      book('', '', slot('1T09:30', '1T10:30')),
    ),
    p('createAppointment', 'without the role', U3, book()),
    p('createAppointment', 'signed out', null, book()),
    p(
      'createAppointment',
      'forged idempotency answer',
      U2,
      `insert into public.idempotency_keys (key, operation, user_id, response) values ('k', 'createAppointment', '${U1}', '{}') returning key`,
    ),
    p(
      'createAppointment',
      'self-granted role',
      U3,
      `insert into public.user_roles values ('${U3}', 'Customer') returning role`,
    ),
    p(
      'confirmAppointment',
      'function',
      U4,
      `select public.confirm_appointment('{"id": "${A1}"}'::jsonb)`,
      true,
    ),
    p(
      'confirmAppointment',
      'status by the barber',
      U4,
      `update public.appointments set status = 'confirmed' where id = '${A1}' returning id`,
    ),
    p(
      'confirmAppointment',
      'status by the owner',
      U1,
      `update public.appointments set status = 'confirmed' where id = '${A1}' returning id`,
    ),
    p(
      'confirmAppointment',
      'other columns by the barber',
      U4,
      `update public.appointments set starts_at = '2030-01-01T08:00Z' where id = '${A1}' returning id`,
    ),
    p(
      'confirmAppointment',
      'delete by the owner',
      U1,
      `delete from public.appointments where id = '${A1}' returning id`,
    ),
    p(
      'confirmAppointment',
      'delete by the barber',
      U4,
      `delete from public.appointments where id = '${A1}' returning id`,
    ),
  ],
};

export const MARKETPLACE = {
  seed: `
    insert into public.user_roles values ('${U1}', 'Seller'), ('${U2}', 'Seller'), ('${U5}', 'Buyer');
    insert into public.stores (id, name) values ('${S1}', 'One'), ('${S2}', 'Two');
    insert into public.tenant_members values ('${S1}', '${U1}'), ('${S2}', '${U2}');
    insert into public.listings (id, title, price, status, store_id)
      values ('${L1}', 'Phone', 100, 'live', '${S1}'), ('${L2}', 'Draft', 50, 'draft', '${S1}');`,
  probes: [
    p(
      'createListing',
      'function',
      U1,
      `select public.create_listing('{"store": "${S1}", "title": "x", "price": "1"}'::jsonb)`,
      true,
    ),
    // R-D: createListing is a function; its table takes no direct insert (allowed before R-D).
    p('createListing', 'table insert as the function would', U1, listing()),
    p('createListing', 'server-set status', U1, listing(', status', ", 'sold'")),
    p('createListing', "another shop's store", U1, listing('', '', S2)),
    p(
      'createListing',
      'self-joined shop',
      U1,
      `insert into public.tenant_members values ('${S2}', '${U1}') returning user_id`,
    ),
    p('markSold', 'function (live)', U1, `select public.mark_sold('{"id": "${L1}"}'::jsonb)`, true),
    p(
      'markSold',
      'function from a state it may not leave',
      U1,
      `select public.mark_sold('{"id": "${L2}"}'::jsonb)`,
    ),
    p('markSold', 'status skipping the move', U1, setListing("status = 'sold'", L2)),
    p('markSold', 'status moved back', U1, setListing("status = 'live'")),
    p('markSold', "another shop's listing", U2, setListing("status = 'sold'")),
    p('markSold', 'into a store the seller is not in', U1, setListing(`store_id = '${S2}'`)),
    p('markSold', 'delete', U1, `delete from public.listings where id = '${L1}' returning id`),
    p(
      'updateListing',
      'shared table: title and price (positive control)',
      U1,
      setListing("title = 'New', price = 5"),
      true,
    ),
    // C2-D: buyers read no listing (R1 unenforceable), so makeOffer is held and the table refuses
    // an offer on any listing, live or draft (it would let a buyer name an unpublished one).
    p(
      'makeOffer',
      'a buyer offer on a listing buyers may not read',
      U5,
      `insert into public.offers (listing_id, amount) values ('${L1}', 90) returning buyer_id`,
    ),
    p(
      'makeOffer',
      'a buyer offer on a draft listing',
      U5,
      `insert into public.offers (listing_id, amount) values ('${L2}', 90) returning buyer_id`,
    ),
  ],
};
