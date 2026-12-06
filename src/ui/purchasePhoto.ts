import { getListing } from '../sim/market';
import { coverPhoto, listingPhotos, stockDesc, type PhotoDesc } from '../images/photos';
import type { Purchase } from '../store/types';

/** What the buyer saw when they bought it: the listing's own photos (never the hidden truth). */
export function purchaseCover(p: Pick<Purchase, 'listingId' | 'itemId'>): PhotoDesc {
  const L = getListing(p.listingId);
  return L ? coverPhoto(L) : stockDesc(p.itemId);
}

export function purchasePhotos(p: Pick<Purchase, 'listingId' | 'itemId'>): PhotoDesc[] {
  const L = getListing(p.listingId);
  return L ? listingPhotos(L) : [stockDesc(p.itemId)];
}
