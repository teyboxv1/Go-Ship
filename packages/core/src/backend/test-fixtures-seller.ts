import { op, type Sample } from './test-fixture-helpers';
import { marketplace } from './test-fixtures';

/*
 * T-SEC-1 (fix plan §6): the marketplace sample plus the seller's own operations — add a listing
 * to their store (a database function: the store row is locked), edit it, mark it sold (a status
 * move), rename their store, and read the offers on their listings. Tests only.
 */
export const marketplaceSellers: Sample = {
  ...marketplace,
  name: 'marketplace-sellers',
  draft: {
    ...marketplace.draft,
    operations: [
      ...marketplace.draft.operations,
      op('createListing', 'command', 'authenticated', 'Listing, Store', 'Seller', 'store, title, price', 'lock:Store'),
      op('updateListing', 'command', 'authenticated', 'Listing', 'Seller', 'title, price, store'),
      op('markSold', 'command', 'authenticated', 'Listing', 'Seller'),
      op('updateStore', 'command', 'authenticated', 'Store', 'Seller', 'name'),
      op('listStoreOffers', 'query', 'authenticated', 'Offer', 'Seller'),
    ],
  },
};
