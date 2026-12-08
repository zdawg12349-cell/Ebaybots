import type { Condition } from '../catalog/types';
import type { AuctionBid, Listing, ScamType, Truth, UserListing } from '../sim/types';

export interface Place {
  lat: number;
  lon: number;
  label: string;
}

export interface Profile {
  username: string;
  displayName: string;
  joined: number;
  home: Place;
  avatarHue: number;
  bio: string;
}

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  muted: boolean;
  reducedMotion: boolean;
  skipUnboxing: boolean;
  photoSource: 'web' | 'render';
  speed: number;
  autoShip: boolean;
  vacation: boolean;
  quality: 'high' | 'balanced';
  /** add shipping insurance to every label by default */
  autoInsure?: boolean;
  /** store-wide automatic answers to Best Offers, as a share of each listing's price (0 = off) */
  offerRules?: { acceptPct: number; declinePct: number };
  /** "Buy 2+, save N%" on the player's own Buy It Now listings (0 = off) */
  orderDiscount?: number;
}

export type LedgerType =
  | 'start'
  | 'purchase'
  | 'sale'
  | 'fee_fvf'
  | 'fee_promo'
  | 'refund_in'
  | 'refund_out'
  | 'label'
  | 'reward'
  | 'bonus'
  | 'insurance'
  | 'donation'
  | 'coupon'
  | 'grading'
  | 'store'
  | 'instant_sale'
  | 'paylater'
  | 'late_fee';

export interface LedgerEntry {
  id: string;
  t: number;
  type: LedgerType;
  amount: number;
  memo: string;
  ref?: string;
}

export interface CartLine {
  listingId: string;
  addedAt: number;
  /** price locked by an accepted offer or a won auction */
  lockedPrice?: number;
  reason?: 'offer' | 'auction' | 'buynow';
  /** an accepted offer or a won auction must be paid by this time */
  payBy?: number;
  saved?: boolean;
}

/** A seller's offer to sell the player an auction item they didn't win, at their highest bid. */
export interface SecondChanceOffer {
  id: string;
  listingId: string;
  sellerId: string;
  price: number;
  /** when the seller sends it (shortly after the auction ends) */
  sentAt: number;
  expiresAt: number;
  status: 'scheduled' | 'open' | 'accepted' | 'declined' | 'expired';
  /** 'outbid': runner-up bid; 'reserve': top bid that didn't reach the reserve */
  reason: 'outbid' | 'reserve';
}

export interface WatchEntry {
  listingId: string;
  addedAt: number;
  priceAtAdd: number;
  notifiedEnding?: boolean;
  /** the seller's "offer to watchers" has been decided */
  notifiedDrop?: boolean;
  /** the last price the player was told about (for price-drop alerts) */
  lastPrice?: number;
}

export interface SearchFilters {
  q: string;
  cat?: string;
  minPrice?: number;
  maxPrice?: number;
  conditions?: Condition[];
  formats?: ('auction' | 'bin' | 'offers')[];
  freeShipping?: boolean;
  fastShipping?: boolean;
  returns?: boolean;
  topRated?: boolean;
  minSellerPct?: number;
  location?: 'any' | 'us' | 'intl' | 'near';
  sold?: boolean;
  specifics?: Record<string, string[]>;
  sort?: SortKey;
  auth?: boolean;
  refurb?: boolean;
  /** only fixed-price listings the seller has marked down */
  sale?: boolean;
  /** only "Low price!" listings (well under the usual price) */
  lowPrice?: boolean;
  /** only listings you can pick up locally */
  pickup?: boolean;
}

export type SortKey = 'best' | 'ending' | 'newest' | 'price_asc' | 'price_desc' | 'distance';

export interface SavedSearch {
  id: string;
  name: string;
  filters: SearchFilters;
  createdAt: number;
  notify: boolean;
  newIds: string[];
  lastSeen: number;
}

export interface MyAuction {
  listingId: string;
  bids: AuctionBid[];
  notified?: Record<string, boolean>;
  resolved?: 'won' | 'lost';
}

export type OfferStatus = 'pending' | 'accepted' | 'declined' | 'countered' | 'expired' | 'withdrawn' | 'purchased';

export interface MyOffer {
  id: string;
  listingId: string;
  sellerId: string;
  amount: number;
  message: string;
  status: OfferStatus;
  counter?: number;
  round: number;
  createdAt: number;
  respondAt: number;
  expiresAt?: number;
  reply?: string;
}

export type ShipStatus = 'processing' | 'shipped' | 'in_transit' | 'auth_center' | 'out_for_delivery' | 'delivered' | 'auth_failed' | 'cancelled' | 'ready_for_pickup' | 'lost';

/** How an order reaches the buyer. */
export type DeliveryKind = 'standard' | 'expedited' | 'oneday' | 'pickup';

export interface Timeline {
  placed: number;
  shipped: number;
  inTransit: number;
  auth?: number;
  outForDelivery: number;
  delivered: number;
}

export interface Purchase {
  id: string;
  orderId: string;
  listingId: string;
  itemId: number;
  title: string;
  condition: Condition;
  price: number;
  /** shipping paid (after any combined shipping discount) */
  shipping: number;
  /** shipped in one package with other items from the same seller */
  combined?: { with: number; saved: number };
  /** the seller's multi-buy discount on this item (price is already after it) */
  volume?: { rate: number; saved: number; with: number };
  /** a coupon code from the listing's title */
  coupon?: { code: string; saved: number };
  /** delivery chosen at checkout (standard = as listed) */
  delivery?: DeliveryKind;
  /** this item's share of a faster-shipping upgrade (already in `shipping`) */
  speedFee?: number;
  /** local pickup: where, when it's ready, the deadline, and when the player collected it */
  pickup?: { place: string; km: number; readyAt: number; by: number; pickedUpAt?: number };
  /** what happens to the package on the way (hidden until it does) */
  transit?: 'lost' | 'damaged';
  sellerId: string;
  returns: 'none' | '30d';
  photos: number;
  stockPhoto: boolean;
  disclosed: string[];
  truth: Truth;
  auth: boolean;
  timeline: Timeline;
  status: ShipStatus;
  notified: string[];
  unboxed: boolean;
  decision: 'none' | 'kept' | 'return_open' | 'returned' | 'refunded';
  caseId?: string;
  feedbackLeft?: boolean;
  carrier: string;
  tracking: string;
  from: Place;
  to: Place;
  fairAtPurchase: number;
  via: 'bin' | 'auction' | 'offer';
  /** listing seed for descriptions etc. */
  descSeed: number;
  vague: boolean;
  invId?: string;
  /** did the authentication center verify it */
  passedAuth?: boolean;
  feedbackFromSeller?: boolean;
  /** BotBucks this purchase earned (taken back if it's refunded) */
  bbEarned?: number;
  /** BotBucks spent on this purchase (given back as BotBucks, not cash, if it's refunded) */
  bbUsed?: number;
  /** when the seller will leave buyer feedback for the player (not every seller does) */
  sellerFeedbackAt?: number;
  /** photo ids of screenshots taken during the 3D inspection (newest last), for return evidence */
  shots?: string[];
}

export interface Address {
  first: string;
  last: string;
  email: string;
  street: string;
  city: string;
  region: string;
  zip: string;
  country: string;
}

export interface Order {
  id: string;
  number: string;
  createdAt: number;
  purchaseIds: string[];
  /** paid with Pay in 4: the plan's id */
  payPlan?: string;
  subtotal: number;
  shipping: number;
  /** what combined shipping took off */
  combinedSaved?: number;
  /** what sellers' multi-buy discounts took off the items */
  volumeSaved?: number;
  /** what coupon codes took off the items */
  couponSaved?: number;
  /** faster-shipping upgrades (already in shipping) */
  speedFees?: number;
  /** given to charity at checkout, on top of the total (final, even if the order is refunded) */
  donation?: { charity: string; pct: number; amount: number };
  tax: number;
  total: number;
  botbucksUsed: number;
  address: Address;
  cardLast4: string;
}

export interface InventoryItem {
  id: string;
  itemId: number;
  /** TRUE condition, as discovered on unboxing */
  condition: Condition;
  missing: string[];
  scam: ScamType | null;
  wrongItemId: number | null;
  broken: boolean;
  costBasis: number;
  acquiredAt: number;
  source: 'purchase' | 'closet';
  purchaseId?: string;
  listingId?: string;
  soldAt?: number;
  title: string;
  /** at the grader (see sell/grading.ts) */
  grading?: { speed: 'standard' | 'express'; fee: number; sentAt: number; readyAt: number };
  /** sold to BotBay's Instant Sell for this much (see sell/instantSell.ts) */
  instantSold?: number;
  /** back from the grader: a 1–10 grade, or "not genuine" (authentic false, score 0) */
  grade?: { score: number; authentic: boolean; cert: string; gradedAt: number; fee: number };
}

export type SaleStatus = 'awaiting_shipment' | 'shipped' | 'delivered' | 'completed' | 'claim' | 'returned' | 'cancelled' | 'lost';

export interface Sale {
  id: string;
  listingId: string;
  itemId: number;
  title: string;
  buyerId: string;
  price: number;
  shipping: number;
  fvf: number;
  promoFee: number;
  label: number;
  net: number;
  soldAt: number;
  status: SaleStatus;
  shipBy: number;
  shippedAt?: number;
  deliverAt?: number;
  deliveredAt?: number;
  claimedCondition: Condition;
  trueCondition: Condition;
  invId: string | null;
  costBasis: number;
  caseId?: string;
  feedbackFromBuyer?: string;
  /** when the happy buyer will get round to leaving feedback (some never do) */
  feedbackDueAt?: number;
  feedbackLeft?: boolean;
  notified: string[];
  from: Place;
  to: Place;
  carrier: string;
  tracking: string;
  late?: boolean;
  via: 'bin' | 'auction' | 'offer' | 'watchers';
  promoted: boolean;
  /** shipping insurance bought with the label (the premium paid) */
  insured?: number;
  /** what happened to the package on the way (decided when it ships, hidden until then) */
  transit?: 'lost' | 'damaged';
  /** sold with the buyer's order discount, together with another sale */
  volume?: { rate: number; with: string };
  /** the buyer used the player's coupon: its code and what it took off */
  coupon?: { code: string; off: number };
  /** share of the item price given to charity */
  donation?: { charity: string; pct: number; amount: number; reversed?: number };
}

export type CaseReason = 'not_as_described' | 'wrong_item' | 'damaged' | 'counterfeit' | 'missing_parts' | 'doesnt_work' | 'changed_mind';

export const CASE_REASON_LABEL: Record<CaseReason, string> = {
  not_as_described: 'Item is not as described',
  wrong_item: 'Received the wrong item',
  damaged: 'Arrived damaged',
  counterfeit: "Doesn't seem authentic (counterfeit)",
  missing_parts: 'Missing parts or pieces',
  doesnt_work: "Doesn't work or is defective",
  changed_mind: 'Changed my mind / no longer needed',
};

export type CaseStatus = 'open' | 'seller_responded' | 'escalated' | 'awaiting_return' | 'return_shipped' | 'closed_refunded' | 'closed_denied' | 'closed_buyer_kept';

export interface CaseMsg {
  from: string;
  text: string;
  t: number;
}

export interface Case {
  id: string;
  role: 'buyer' | 'seller';
  purchaseId?: string;
  saleId?: string;
  counterpartyId: string;
  reason: CaseReason;
  details: string;
  screenshotId?: string;
  status: CaseStatus;
  messages: CaseMsg[];
  createdAt: number;
  nextAt: number;
  sellerStance?: 'accept' | 'partial' | 'refuse';
  decision?: { valid: boolean; note: string; at: number };
  returnLabel?: { shippedAt?: number; deliverAt?: number; delivered?: boolean };
  refundAmount: number;
  stage: number;
}

export interface ChatMsg {
  id: string;
  from: string;
  text: string;
  t: number;
}

export interface Thread {
  id: string;
  botId: string;
  listingId?: string;
  subject: string;
  messages: ChatMsg[];
  unread: number;
  lastAt: number;
  typingUntil?: number;
  pendingReplies: { at: number; text: string }[];
}

export type NotifType =
  | 'outbid'
  | 'won'
  | 'lost'
  | 'offer'
  | 'sold'
  | 'message'
  | 'shipping'
  | 'delivered'
  | 'saved_search'
  | 'price_drop'
  | 'ending'
  | 'feedback'
  | 'case'
  | 'achievement'
  | 'question'
  | 'system';

export interface Notification {
  id: string;
  t: number;
  type: NotifType;
  title: string;
  body: string;
  link?: string;
  read: boolean;
}

export interface FeedbackEntry {
  id: string;
  t: number;
  from: string;
  to: string;
  role: 'buyer' | 'seller';
  rating: 'positive' | 'neutral' | 'negative';
  stars?: { described: number; communication: number; shippingTime: number; shippingCost: number };
  comment: string;
  title: string;
  price: number;
  /** the transaction it's about: one of the player's sales, or one of their purchases */
  saleId?: string;
  purchaseId?: string;
}

export interface Question {
  id: string;
  listingId: string;
  botId: string;
  text: string;
  t: number;
  answer?: string;
  answeredAt?: number;
  threadId?: string;
  /** how the asker took the player's answer, and what they did next */
  reaction?: QuestionReaction;
}

export interface QuestionReaction {
  kind: 'helpful' | 'ok' | 'vague' | 'rude' | 'confusing';
  /** how the answer came across, for the seller */
  why: string;
  /** answered within 10 minutes of the question */
  quick: boolean;
  /** when the bot replies, and when it decides */
  replyAt: number;
  decideAt: number;
  replied?: boolean;
  reply?: string;
  /** a price from the answer: the seller's own, or a yes to the bot's */
  price?: number;
  invitesOffer?: boolean;
  firm?: boolean;
  outcome?: 'bought' | 'offer' | 'watching' | 'bidding' | 'passed' | 'gone';
  /** "drop it to $X and I'll buy it" (offers off), until when */
  wantsAt?: number;
  wantsUntil?: number;
}

export interface BotOffer {
  id: string;
  listingId: string;
  botId: string;
  amount: number;
  status: OfferStatus;
  createdAt: number;
  expiresAt: number;
  counter?: number;
  round: number;
  message: string;
  /** when the bot answers the player's counteroffer */
  respondAt?: number;
  /** the bot's private maximum */
  wtp: number;
  reply?: string;
}

export interface Report {
  listingId: string;
  t: number;
  reason: string;
  outcome: 'pending' | 'scam_confirmed' | 'no_violation';
  decideAt: number;
}

export interface SellDraft {
  id: string;
  updatedAt: number;
  data: SellForm;
}

export interface SellForm {
  photoIds: string[];
  title: string;
  itemId: number | null;
  categoryId: string;
  condition: Condition | '';
  description: string;
  specifics: [string, string][];
  format: 'bin' | 'auction';
  price: string;
  acceptOffers: boolean;
  autoAccept: string;
  autoDecline: string;
  startPrice: string;
  reserve: string;
  /** auctions: optional Buy It Now price */
  buyNow?: string;
  /** relist automatically if it ends unsold: how many times (0 = don't) */
  autoRelist?: number;
  /** lower the price by this many percent each time it relists */
  relistDrop?: number;
  /** never relist below this price (blank: no limit) */
  relistFloor?: string;
  /** give a share of the sale price to this charity ('' = none) */
  charityId?: string;
  /** the share, 0.1–1 */
  charityPct?: number;
  durationMin: number;
  freeShipping: boolean;
  shippingCost: string;
  handlingMin: number;
  returns: 'none' | '30d';
  promote: boolean;
  promoRate: number;
  invId: string | null;
}

/** Saved locally only. The full card number and CVV are never stored. */
export interface SavedCheckout {
  address: Address;
  cardLast4: string;
  cardBrand: string;
  expiry: string;
  nameOnCard: string;
}

export interface Viewed {
  listingId: string;
  itemId: number;
  t: number;
}

export interface ScheduledEvent {
  id: string;
  at: number;
  kind: string;
  ref: string;
}

/** One Pay in 4 payment. `amount` can shrink if part of the order is refunded. */
export interface Installment {
  due: number;
  amount: number;
  paid: number;
  paidAt?: number;
  /** missed its due date */
  late?: boolean;
  fee?: number;
  feePaid?: number;
}

/** "Pay in 4": a quarter at checkout, the rest in three payments (see checkout/payLater.ts). */
export interface PayPlan {
  id: string;
  orderId: string;
  orderNumber: string;
  /** the order amount split into four */
  total: number;
  createdAt: number;
  installments: Installment[];
  status: 'active' | 'overdue' | 'paid';
}

export type StoreTheme = 'teal' | 'violet' | 'orange' | 'pink' | 'slate';

/** The player's store (see sell/store.ts). */
export interface Store {
  name: string;
  slug: string;
  about: string;
  theme: StoreTheme;
  openedAt: number;
  /** the subscription is paid up to here */
  paidUntil: number;
  autoRenew: boolean;
  status: 'open' | 'closed';
  /** listing ids shown at the top of the store (up to 4) */
  featured: string[];
  /** bots following the store: they hear about new listings */
  followers: string[];
  closedAt?: number;
}

export interface GameState {
  version: number;
  /** the player's store, once they've opened one */
  store?: Store;
  /** Pay in 4 plans */
  payPlans?: PayPlan[];
  createdAt: number;
  profile: Profile;
  settings: Settings;
  clock: { baseSim: number; baseReal: number; speed: number; lastProcessed: number };
  wallet: number;
  botbucks: number;
  ledger: LedgerEntry[];
  cart: CartLine[];
  watchlist: WatchEntry[];
  savedSearches: SavedSearch[];
  savedSellers: string[];
  recentSearches: string[];
  viewed: Viewed[];
  auctions: MyAuction[];
  offers: MyOffer[];
  orders: Order[];
  purchases: Purchase[];
  inventory: InventoryItem[];
  listings: UserListing[];
  drafts: SellDraft[];
  sales: Sale[];
  cases: Case[];
  threads: Thread[];
  notifications: Notification[];
  feedback: FeedbackEntry[];
  questions: Question[];
  botOffers: BotOffer[];
  secondChance: SecondChanceOffer[];
  reports: Report[];
  /** listing ids that left the market because of the player (bought, removed by a report) */
  taken: string[];
  checkout: { saved: SavedCheckout | null; verifiedEmails: string[]; askedToSave: boolean };
  achievements: Record<string, number>;
  stats: {
    scamsFallenFor: number;
    scamsReported: number;
    casesWon: number;
    casesLost: number;
    claimsAgainstMe: number;
    unboxed: number;
    snipes: number;
    offersAccepted: number;
    lateShipments: number;
    falseReports: number;
    /** Net worth on day one: the starting wallet plus what the closet items were worth. Profit is measured from here. */
    startWorth?: number;
  };
  counters: { order: number; listing: number; id: number };
  onboarded: boolean;
}

export type { Listing, UserListing };
