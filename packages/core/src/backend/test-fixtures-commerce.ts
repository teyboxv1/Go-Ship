/* Commerce samples of the Phase 2 plan: perfume store and marketplace. Tests only. */
import { bp, entity, f, op, rule, spec, type Sample } from './test-fixture-helpers';

export const perfume: Sample = {
  name: 'perfume',
  blueprint: bp('An online perfume store in Saudi Arabia with cart and checkout.', [
    'Browse perfumes by family and price',
    'Cart and checkout with payment',
    'Out of stock items cannot be ordered',
  ]),
  spec: spec(
    [
      entity('Perfume', [
        f('name', 'string'),
        f('price', 'number', 'SAR'),
        f('stock', 'number'),
        f('published', 'boolean'),
        f('costPrice', 'number', 'optional'),
        f('tags', 'list of Tag'),
      ]),
      entity('Tag', [f('label', 'string')]),
      // Real S5 shape: a mock sign-in table with a password, an address, lines stored as text.
      entity('Customer', [
        f('fullName', 'string'),
        f('email', 'string'),
        f('mobile', 'string'),
        f('password', 'string'),
      ]),
      entity('Address', [f('customerId', 'string'), f('city', 'string'), f('street', 'string')]),
      entity('Order', [
        f('total', 'number', 'optional — the checkout rule sets it'),
        f('status', 'enum(placed|paid|shipped)'),
        f('address', 'Address id'),
        f('items', 'string'),
      ]),
      entity('OrderItem', [
        f('perfume', 'Perfume id'),
        f('name', 'string'),
        f('quantity', 'number'),
        f('unitPrice', 'number'),
      ]),
    ],
    ['Shopper', 'Admin'],
    [
      rule('R1', 'Stock', 'Cannot order more than stock'),
      rule('R2', 'Checkout', 'Price is fixed at order time'),
    ],
  ),
  draft: {
    operations: [
      op('browsePerfumes', 'query', 'public', 'Perfume', 'Shopper', '', 'none', 'read'),
      op(
        'registerWithEmail',
        'command',
        'public',
        'Customer',
        'Shopper',
        'fullName, email, password',
        'none',
        'create',
      ),
      op('getMyProfile', 'query', 'authenticated', 'Customer', 'Shopper', '', 'none', 'read'),
      op('getSalesTotals', 'query', 'authenticated', 'Order', 'Admin', '', 'none', 'read'),
      op(
        'placeOrder',
        'command',
        'authenticated',
        'Order, OrderItem, Perfume',
        'Shopper',
        'items (perfume, quantity), address (city, street)',
        'lock:Perfume',
        'create',
      ),
      op('createGhost', 'command', 'authenticated', 'Unicorn', 'Shopper', '', 'none', 'create'),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'Stock never negative',
        enforcement: 'transaction',
        location: 'placeOrder',
      },
    ],
    stateMachines: [],
    queryPatterns: [
      'Perfume: filter published=true, name, price; sort price; by browsePerfumes',
      'Order: sum total; count; group status; by getSalesTotals',
    ],
    ownership: ['Order: shopper', 'OrderItem: via Order', 'Address: customer'],
    checks: [],
    derived: [],
  },
};

export const marketplace: Sample = {
  name: 'marketplace',
  blueprint: bp('A marketplace where sellers list used phones and buyers make offers.', [
    'Sellers list items with photos upload',
    'Buyers make offers; admins review listings',
  ]),
  spec: spec(
    [
      entity('Store', [f('name', 'string')]),
      entity('Listing', [
        f('title', 'string'),
        f('price', 'number'),
        f('status', 'enum(draft|live|sold)'),
      ]),
      entity('Offer', [f('listing', 'Listing id'), f('amount', 'number')]),
    ],
    ['Buyer', 'Seller', 'Admin'],
    [
      rule('R1', 'Listings', 'Only live listings are visible to buyers'),
      rule('R2', 'Offers', 'A seller sees only offers on own listings'),
    ],
  ),
  draft: {
    operations: [
      op('browseListings', 'query', 'public', 'Listing', 'Buyer', '', 'none', 'read'),
      op(
        'makeOffer',
        'command',
        'authenticated',
        'Offer, Listing',
        'Buyer',
        'listing, amount',
        'none',
        'create',
      ),
    ],
    invariants: [
      {
        rule: 'R1',
        statement: 'Buyers read live listings only',
        enforcement: 'rls',
        location: 'Listing',
      },
      { rule: 'R2', statement: 'Sellers read own offers', enforcement: 'rls', location: 'Offer' },
    ],
    stateMachines: [
      'Listing.status: draft>live by Admin via approveListing; live>sold by Seller via markSold',
    ],
    queryPatterns: ['Listing: filter status,price; sort createdAt; by browseListings'],
    ownership: ['Listing: tenant Store', 'Offer: buyer'],
    checks: [],
    derived: [],
  },
};

/** The Supabase profile pattern: a customer row's id is the auth user id; orders belong to customers. */
export const coffee: Sample = {
  name: 'coffee',
  blueprint: bp(
    'A coffee shop app: customers sign in, order drinks for pickup and collect stars.',
    ['Customers sign in and see their own orders', 'Order drinks for pickup'],
  ),
  spec: spec(
    [
      entity('Customer', [
        f('name', 'string'),
        f('email', 'string', 'unique'),
        f('orderCount', 'number'),
      ]),
      entity('MenuItem', [
        f('name', 'string'),
        f('price', 'number', 'SAR'),
        f('category', 'string'),
      ]),
      entity('Order', [
        f('customer', 'Customer id'),
        f('total', 'number'),
        f('status', 'enum(received|ready|picked-up)'),
        f('createdAt', 'date'),
        f('starsEarned', 'number'),
        f('lines', 'list of OrderLine'),
      ]),
      entity('OrderLine', [f('menuItem', 'MenuItem id'), f('quantity', 'number')]),
    ],
    ['Customer', 'Barista'],
    [rule('R1', 'Orders', 'A customer sees only their own orders')],
  ),
  draft: {
    operations: [
      op('listMenu', 'query', 'public', 'MenuItem', 'Customer', '', 'none', 'read'),
      op(
        'placeOrder',
        'command',
        'authenticated',
        'Order, OrderLine',
        'Customer',
        'customer',
        'none',
        'create',
      ),
    ],
    invariants: [
      { rule: 'R1', statement: 'Own orders only', enforcement: 'rls', location: 'Order' },
    ],
    stateMachines: ['Order.status: received>ready by Barista via markReady'],
    queryPatterns: ['Order: filter customer; sort createdAt desc; by listOrders'],
    ownership: ['Customer: id (auth user id)', 'Order: customer'],
    checks: [
      'OrderLine.quantity: 1..10',
      'MenuItem.price: 0.50..50.00',
      'MenuItem.category: in(coffee|tea|sweets)',
    ],
    derived: ['Order.starsEarned = floor(total / 100)', 'Customer.orderCount = count(Order)'],
  },
};
