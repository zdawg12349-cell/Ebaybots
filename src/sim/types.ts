import type { Condition } from '../catalog/types';
import type { SimState } from './auctionSim';

export type Format = 'auction' | 'bin';

export type ScamType = 'bricks' | 'empty' | 'knockoff' | 'printout' | 'wrong_model' | 'downgrade';

export const SCAM_LABEL: Record<ScamType, string> = {
  bricks: 'Box of bricks',
  empty: 'Empty box',
  knockoff: 'Counterfeit / knockoff',
  printout: 'Printed photo of the item',
  wrong_model: 'Wrong / older model',
  downgrade: 'Condition far worse than described',
};

/** What is REALLY in the box. Hidden from the player until delivery. */
export interface Truth {
  condition: Condition;
  scam: ScamType | null;
  missing: string[];
  /** the seller honestly misjudged the condition (not a scam) */
  mistaken: boolean;
  wrongItemId: number | null;
  /** does not power on / function */
  broken: boolean;
}

export interface ListingCoupon {
  code: string;
  /** dollars off the Buy It Now price */
  off: number;
  /** the player's coupons: what they paid up front (it funds the buyer's discount) */
  paid?: number;
  createdAt?: number;
  /** a buyer used it (or it was settled when the listing ended) */
  used?: boolean;
}

export interface Listing {
  id: string;
  kind: 'bot' | 'user';
  slot: number;
  gen: number;
  itemId: number;
  sellerId: string;
  title: string;
  condition: Condition;
  format: Format;
  acceptsOffers: boolean;
  /** BIN price, or auction starting bid */
  price: number;
  /** the seller's usual price while this fixed-price listing is on sale (0 = not on sale) */
  wasPrice: number;
  reserve: number;
  /** auctions only: a Buy It Now price, open until the first bid (0 or missing = none) */
  buyNow?: number;
  shipping: number;
  speed: 'standard' | 'expedited';
  /** sim-minutes the seller takes to ship */
  handlingMin: number;
  returns: 'none' | '30d';
  start: number;
  end: number;
  /** number of real photos the seller took */
  photos: number;
  stockPhoto: boolean;
  promoted: boolean;
  promoRate: number;
  refurbished: boolean;
  watchersBase: number;
  viewsBase: number;
  truth: Truth;
  /** parts the seller openly says are missing */
  disclosed: string[];
  /** bot BIN listing: when it sells to another bot (null = never) */
  soldAt: number | null;
  soldPrice: number;
  /** seller's private minimum for offers */
  floor: number;
  /** a price cut the seller makes partway through if it hasn't sold: when, to what, from what */
  drop?: { at: number; price: number; from: number };
  /** a coupon code for this listing (see pricing/coupons.ts) */
  coupon?: ListingCoupon;
  descSeed: number;
  /** auctions only: deterministic bidder seed */
  bidSeed: number;
  vague: boolean;
}

export interface UserListing extends Listing {
  kind: 'user';
  status: 'active' | 'sold' | 'unsold' | 'ended';
  description: string;
  specifics: [string, string][];
  photoIds: string[];
  autoAccept: number;
  autoDecline: number;
  /** inventory item this listing sells (if any) */
  invId: string | null;
  /** a graded item: its grade and certificate number */
  grade?: { score: number; cert: string };
  views: number;
  watchers: number;
  /** ids of bots watching */
  watcherIds: string[];
  createdAt: number;
  durationMin: number;
  soldTo: string | null;
  /** bot bids on my auctions */
  bids: AuctionBid[];
  /** my auction's bidders and their plans (who comes back when) */
  sim?: SimState;
  /** a paid promotion package */
  promo?: { plan: 'boost' | 'spotlight' | 'featured' | 'premium'; boughtAt: number; until: number; paid: number };
  /** bots that watched it while I was away, and when they'll come back to decide */
  pendingBuyers?: { id: string; at: number }[];
  categoryId: string;
  lastBotCheck: number;
  /** "Send offer to watchers" */
  watcherOffer?: { price: number; sentAt: number; expiresAt: number; decided: boolean };
  /** listing edits that bots react to */
  priceHistory: { t: number; price: number }[];
  closet: boolean;
  /** automatic relist: times left, the price drop each time (%), the lowest price, and how many times it has relisted */
  relist?: { left: number; dropPct: number; floor: number; done: number };
  /** the listing this one was automatically relisted as */
  relistedAs?: string;
  /** share of the sale price given to a charity */
  charity?: { id: string; pct: number };
}

export interface AuctionBid {
  t: number;
  bidder: string;
  /** the max (proxy) amount the bidder entered */
  max: number;
}

export interface BidHistoryRow {
  t: number;
  bidder: string;
  amount: number;
}

export interface AuctionState {
  price: number;
  highBidder: string | null;
  highMax: number;
  bidCount: number;
  bidders: number;
  history: BidHistoryRow[];
  reserveMet: boolean;
  ended: boolean;
  /** the user's current standing */
  myMax: number;
  myStatus: 'none' | 'winning' | 'outbid' | 'won' | 'lost';
}
