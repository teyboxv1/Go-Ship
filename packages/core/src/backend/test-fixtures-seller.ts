import { op, type Sample } from './test-fixture-helpers';
import { marketplace } from './test-fixtures';

/*
 * T-SEC-1 (fix plan §6): the marketplace sample plus the seller's own operations — add a listing
 * to their store (a database function: the store row is locked), edit it, mark it sold (a status
 * move), rename their store, read their store's listings and the offers on them. Tests only.
 * The sample's public `browseListings` is held (its R1 "live listings only" names no column and
 * the query has no status filter), so sellers see their listings through their own query.
 */
export const marketplaceSellers: Sample = {
  ...marketplace,
  name: 'marketplace-sellers',
  draft: {
    ...marketplace.draft,
    operations: [
      ...marketplace.draft.operations,
      op(
        'createListing',
        'command',
        'authenticated',
        'Listing, Store',
        'Seller',
        'store, title, price',
        'lock:Store',
        'create',
      ),
      op(
        'updateListing',
        'command',
        'authenticated',
        'Listing',
        'Seller',
        'title, price, store',
        'none',
        'update',
      ),
      op('markSold', 'command', 'authenticated', 'Listing', 'Seller', '', 'none', 'transition'),
      op('updateStore', 'command', 'authenticated', 'Store', 'Seller', 'name', 'none', 'update'),
      op('listStoreOffers', 'query', 'authenticated', 'Offer', 'Seller', '', 'none', 'read'),
      op('listStoreListings', 'query', 'authenticated', 'Listing', 'Seller', '', 'none', 'read'),
    ],
  },
};
