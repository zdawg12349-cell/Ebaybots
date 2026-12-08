import { couponText, fitCouponText } from '../pricing/coupons';
import { hashInts, rand01, Rng, WORLD_SEED, clamp } from '../lib/rng';
import { getCatalog, getItem, findOtherModel } from '../catalog';
import type { Condition, ItemType } from '../catalog/types';
import { CONDITION_RANK, CONDITIONS } from '../catalog/types';
import { getBots, pickSeller, type Personality, accountAgeDays } from '../bots/botGen';
import { DAY, HOUR, MIN, fairValue, sellerPrice, round2 } from '../pricing/market';
import type { Listing, ScamType, Truth } from './types';
import { auctionState } from './auction';

export const SLOT_COUNT = 37000;
const AUCTION_SHARE = 0.3;

interface SlotMeta {
  cycle: Float64Array;
  phase: Float64Array;
  auction: Uint8Array;
}

let meta: SlotMeta | null = null;
function slotMeta(): SlotMeta {
  if (meta) return meta;
  const cycle = new Float64Array(SLOT_COUNT);
  const phase = new Float64Array(SLOT_COUNT);
  const auction = new Uint8Array(SLOT_COUNT);
  for (let s = 0; s < SLOT_COUNT; s++) {
    const r = new Rng(hashInts(WORLD_SEED, s, 0x5107));
    const isAuction = r.next() < AUCTION_SHARE;
    auction[s] = isAuction ? 1 : 0;
    let c: number;
    if (isAuction) {
      // 3 minutes … 3 days, skewed short so lots of auctions end while you play
      const lo = Math.log(3 * MIN);
      const hi = Math.log(3 * DAY);
      c = Math.exp(lo + (hi - lo) * Math.pow(r.next(), 1.1));
    } else {
      const lo = Math.log(2 * HOUR);
      const hi = Math.log(12 * DAY);
      c = Math.exp(lo + (hi - lo) * r.next());
    }
    cycle[s] = Math.round(c);
    phase[s] = Math.floor(r.next() * c);
  }
  meta = { cycle, phase, auction };
  return meta;
}

export function genAt(slot: number, t: number): number {
  const m = slotMeta();
  return Math.floor((t - m.phase[slot]) / m.cycle[slot]);
}

/** Newer catalog models show up in listings that start after they were added. */
const EXTRAS_FROM = Date.UTC(2026, 11, 6, 23, 0);

const baseCounts = new Map<string, number>();
/** How many of a leaf's items are from the original catalog (they come first in its list). */
function baseInLeaf(leaf: string): number {
  let n = baseCounts.get(leaf);
  if (n === undefined) {
    const c = getCatalog();
    n = (c.byLeaf.get(leaf) ?? []).filter((id) => id < c.baseCount).length;
    baseCounts.set(leaf, n);
  }
  return n;
}

let leafTable: Map<string, { leaves: string[]; weights: number[] }> | null = null;
function leavesFor(topId: string) {
  if (!leafTable) {
    leafTable = new Map();
    const c = getCatalog();
    for (const t of c.topIds) {
      const leaves = c.categories.get(t)!.children;
      const weights = leaves.map((l) => {
        const spec = c.leafSpec.get(l)!;
        // weighted by the original catalog, so adding models never reshuffles the world
        return spec.demand * Math.sqrt(baseInLeaf(l) || 1);
      });
      leafTable.set(t, { leaves, weights });
    }
  }
  return leafTable.get(topId)!;
}

const COND_W: Record<string, number[]> = {
  premium: [55, 15, 20, 10, 0, 0],
  honest: [14, 9, 20, 36, 13, 8],
  flipper: [10, 10, 30, 36, 9, 5],
  sketchy: [30, 10, 25, 25, 5, 5],
  scammer: [72, 14, 14, 0, 0, 0],
  default: [10, 8, 22, 40, 12, 8],
};

export const MISSING: Record<string, string[]> = {
  console: ['controller', 'HDMI cable', 'power cord'],
  handheld: ['charging dock', 'charger', 'Joy grips'],
  controller: ['USB-C cable'],
  phone: ['charging cable', 'SIM tool'],
  tablet: ['charger', 'stylus'],
  laptop: ['charger'],
  camera: ['battery', 'charger', 'body cap', 'strap'],
  lens: ['front lens cap', 'lens hood'],
  headphones: ['carrying case', 'audio cable'],
  earbuds: ['charging cable', 'extra ear tips'],
  speaker: ['charging cable'],
  watch: ['original box', 'papers', 'extra links'],
  gpu: ['support bracket', 'power adapter'],
  drone: ['remote controller', 'spare propellers', 'battery'],
  guitar: ['tremolo arm', 'case'],
  synth: ['power supply'],
  pedal: ['power supply'],
  screen: ['stand', 'remote'],
  drill: ['battery', 'charger'],
  setbox: ['instructions', 'some pieces'],
  figure: ['accessories', 'stand'],
  appliance: ['lid', 'accessory attachment'],
  keyboard: ['USB cable', 'keycap puller'],
  device: ['power cable', 'manual'],
  bag: ['dust bag', 'shoulder strap'],
  sneaker: ['original box', 'extra laces'],
};

const BOXED: Set<string> = new Set([
  'console',
  'handheld',
  'phone',
  'tablet',
  'laptop',
  'gpu',
  'camera',
  'headphones',
  'earbuds',
  'speaker',
  'drone',
  'controller',
  'screen',
  'appliance',
  'setbox',
  'device',
  'synth',
  'keyboard',
  'mouse',
  'lens',
  'drill',
]);
const KNOCKOFF: Set<string> = new Set(['sneaker', 'bag', 'watch', 'cardslab', 'bottle', 'sunglasses', 'earbuds', 'ring', 'necklace', 'garment', 'coin', 'figure']);

function pickScam(item: ItemType, r: Rng): ScamType {
  const f = item.recipe.family;
  const opts: ScamType[] = [];
  const w: number[] = [];
  if (BOXED.has(f)) {
    opts.push('bricks', 'empty', 'printout', 'wrong_model', 'downgrade');
    w.push(26, 16, 18, 22, 18);
  }
  if (KNOCKOFF.has(f)) {
    opts.push('knockoff', 'downgrade', 'empty', 'printout');
    w.push(60, 18, 10, 12);
  }
  if (!opts.length) {
    opts.push('downgrade', 'wrong_model', 'empty', 'knockoff');
    w.push(40, 25, 15, 20);
  }
  return r.weighted(opts, w);
}

function downgrade(c: Condition, steps: number): Condition {
  const rank = Math.max(0, CONDITION_RANK[c] - steps);
  // ranks: 5 NIB … 0 PARTS; a "new" item that's not new reads as Like new / Used
  return CONDITIONS.find((x) => CONDITION_RANK[x] === rank)!;
}

const PREFIX: Record<Condition, string[]> = {
  NEW_IN_BOX: ['NEW', 'Brand New', 'NEW SEALED', 'NIB', '', '', ''],
  NEW_OTHER: ['New Open Box', 'Open Box', 'New (Other)', ''],
  LIKE_NEW: ['Mint', 'Excellent', 'Like New', '', ''],
  USED: ['', '', 'Used', 'Good Condition', 'Pre-Owned'],
  FAIR: ['Fair Condition', 'Worn', 'Well Loved', 'Heavy Wear'],
  PARTS: ['FOR PARTS', 'BROKEN', 'AS-IS', 'For Parts/Repair'],
};
const SUFFIX: Record<string, string[]> = {
  premium: ['Free Shipping', 'Fast Ship', 'Authentic', 'Warranty', '', ''],
  honest: ['w/ Box', 'Tested Working', 'Free Ship', 'Great Shape', '', '', ''],
  flipper: ['Tested', 'Clean!', 'Fast Free Ship', 'Ships Today', '', ''],
  sketchy: ['READ', 'as is', 'no returns', 'L@@K', '', ''],
  scammer: ['FAST SHIPPING!!', 'L@@K', 'BEST PRICE', '100% Authentic', 'Rare!!', 'CHEAP'],
  default: ['', '', 'Tested', 'Nice', 'Bundle', 'Rare'],
};

function buildTitle(item: ItemType, cond: Condition, p: Personality, missing: string[], free: boolean, r: Rng): string {
  let pre = r.pick(PREFIX[cond]);
  if ((item.recipe.family === 'cardslab' || item.recipe.family === 'coin') && cond !== 'PARTS') pre = r.chance(0.6) ? '' : pre;
  // never contradict the condition ("For Parts … Tested Working")
  const clash = cond === 'PARTS' ? /tested|working|great|clean|warranty|mint/i : cond === 'FAIR' ? /great|clean|mint/i : cond === 'NEW_IN_BOX' ? /tested|w\/ box/i : null;
  const sufPool = (SUFFIX[p] ?? SUFFIX.default).filter((x) => (free || !/free/i.test(x)) && !(clash && clash.test(x)));
  let suf = r.pick(sufPool);
  if (missing.length) suf = `No ${missing[0].replace(/^(original )/, '')}`;
  let title = `${pre ? pre + ' ' : ''}${item.name}${suf ? ' ' + suf : ''}`;
  if (title.length > 80) title = `${pre ? pre + ' ' : ''}${item.name}`;
  if (title.length > 80) title = item.name.slice(0, 80);
  if (p === 'scammer' && r.chance(0.4)) title = title.toUpperCase().slice(0, 80);
  return title;
}

/** Build the bot listing occupying `slot` during generation `gen`. Pure function. */
export function makeListing(slot: number, gen: number): Listing {
  const m = slotMeta();
  const r = new Rng(hashInts(WORLD_SEED, slot, gen, 0x1157));
  const seller = pickSeller(r);
  const p = seller.personality;
  const c = getCatalog();
  const topId = r.chance(0.86) ? r.pick(seller.storeCats) : r.pick(c.topIds);
  const lt = leavesFor(topId);
  const leaf = r.weighted(lt.leaves, lt.weights);
  const cycle = m.cycle[slot];
  const start = m.phase[slot] + gen * cycle;
  const end = start + cycle;
  const pool = c.byLeaf.get(leaf)!;
  const baseN = baseInLeaf(leaf);
  let itemId = pool[Math.floor(r.next() * baseN)];
  // newer models get their fair share of listings, picked from a separate stream so every
  // other listing stays exactly as it was
  const extraN = pool.length - baseN;
  if (extraN > 0 && start >= EXTRAS_FROM && rand01(WORLD_SEED, slot, gen, 0xadd) < extraN / pool.length) itemId = pool[baseN + Math.floor(rand01(WORLD_SEED, slot, gen, 0xadd2) * extraN)];
  const item = getItem(itemId);
  const format = m.auction[slot] ? 'auction' : 'bin';
  const fam = item.recipe.family;

  let cw = COND_W[p] ?? COND_W.default;
  if (fam === 'cardslab' || fam === 'coin' || item.categoryId === 'sealed-tcg') cw = [60, 12, 22, 5, 1, 0];
  let condition = r.weighted(CONDITIONS, cw);
  if (item.year < 1985 && (condition === 'NEW_IN_BOX' || condition === 'NEW_OTHER') && fam !== 'coin' && fam !== 'cardslab') condition = r.chance(0.5) ? 'LIKE_NEW' : 'USED';
  const isNewish = condition === 'NEW_IN_BOX' || condition === 'NEW_OTHER';
  if (/Sealed/.test(item.name)) condition = r.chance(0.9) ? 'NEW_IN_BOX' : 'NEW_OTHER';
  else if (item.categoryId === 'retro-games' && isNewish) condition = r.chance(0.5) ? 'LIKE_NEW' : 'USED';

  // ── Scam decision (signals: low price, new account, no photos, vague text, risky item)
  const ageDays = accountAgeDays(seller, start);
  let scamP = p === 'scammer' ? (item.baseValue > 120 ? 0.85 : 0.3) : p === 'sketchy' ? 0.07 : p === 'honest' ? 0.002 : p === 'premium' ? 0.0005 : p === 'flipper' ? 0.006 : 0.008;
  scamP *= 0.45 + item.scamRisk;
  if (condition === 'NEW_IN_BOX' && ageDays < 30) scamP *= 1.4;
  const isScam = r.chance(clamp(scamP, 0, 0.95));
  if (isScam && (condition === 'USED' || condition === 'FAIR' || condition === 'PARTS')) condition = r.pick(['NEW_IN_BOX', 'NEW_IN_BOX', 'LIKE_NEW'] as Condition[]);

  // ── Truth
  let disclosed: string[] = [];
  const truth: Truth = { condition, scam: null, missing: [], mistaken: false, wrongItemId: null, broken: condition === 'PARTS' };
  if (isScam) {
    let st = pickScam(item, r);
    if (st === 'wrong_model') {
      const other = findOtherModel(item);
      if (other) truth.wrongItemId = other.id;
      else st = 'downgrade';
    }
    truth.scam = st;
    if (st === 'downgrade') {
      truth.condition = r.chance(0.6) ? 'FAIR' : 'PARTS';
      truth.broken = truth.condition === 'PARTS';
    }
    if (st === 'knockoff') truth.condition = r.chance(0.5) ? condition : downgrade(condition, 1);
  } else {
    const acc = p === 'premium' ? 0.985 : p === 'honest' ? 0.94 : p === 'flipper' ? 0.85 : p === 'sketchy' ? 0.58 : p === 'scammer' ? 0.8 : 0.86;
    if (!r.chance(acc) && condition !== 'PARTS') {
      const steps = p === 'sketchy' && r.chance(0.3) ? 2 : 1;
      truth.condition = downgrade(condition, steps);
      truth.mistaken = p === 'honest' || p === 'premium' || p === 'collector' || p === 'bargain' || p === 'impatient' || p === 'lowballer';
    }
    const missP = p === 'sketchy' ? 0.15 : p === 'premium' ? 0.01 : 0.06;
    const parts = MISSING[fam];
    if (parts && condition !== 'NEW_IN_BOX' && r.chance(missP)) {
      const part = r.pick(parts);
      truth.missing = [part];
      if ((p === 'honest' || p === 'premium' || p === 'flipper') && r.chance(0.7)) disclosed = [part];
      else if (p !== 'sketchy') truth.mistaken = true;
    }
    if (truth.condition === 'PARTS') truth.broken = true;
  }

  // ── Price
  const fair = fairValue(item, condition, start);
  const pm: Record<string, [number, number]> = {
    premium: [1.04, 1.28],
    honest: [0.9, 1.12],
    flipper: [1.0, 1.24],
    sketchy: [0.72, 1.0],
    scammer: isScam ? [0.33, 0.62] : [0.84, 1.0],
    default: [0.78, 1.16],
  };
  const range = pm[p] ?? pm.default;
  const binPrice = Math.max(0.99, sellerPrice(fair * r.float(range[0], range[1]), r));
  let price = binPrice;
  let reserve = 0;
  if (format === 'auction') {
    const startFrac = isScam ? r.pick([0.3, 0.4, 0.5]) : r.pick([0.005, 0.05, 0.1, 0.25, 0.4, 0.6, 0.75]);
    price = Math.max(0.99, sellerPrice(fair * startFrac, r));
    if (r.chance(p === 'premium' || fam === 'cardslab' || fam === 'watch' ? 0.35 : 0.14)) reserve = round2(fair * r.float(0.78, 1.0));
    if (reserve && reserve <= price) reserve = 0;
  }
  // ── A seller-run sale (what Daily Deals are made of): a few trusted sellers mark a fixed-price
  // listing down from their usual price. Drawn from its own hash so the rest of this listing's
  // random stream, and so the rest of the world, stays exactly the same.
  let wasPrice = 0;
  if (format === 'bin' && !isScam && (p === 'honest' || p === 'premium' || p === 'flipper') && binPrice >= 12 && rand01(WORLD_SEED, slot, gen, 0xdea1) < 0.07) {
    const sale = binPrice * (1 - (0.12 + rand01(WORLD_SEED, slot, gen, 0xdea2) * 0.23)); // 12–35% off
    const salePrice = sale < 100 ? Math.floor(sale) + 0.99 : Math.round(sale / 5) * 5 - 0.01;
    if (salePrice < binPrice * 0.95) {
      wasPrice = binPrice;
      price = salePrice;
    }
  }

  // ── Buy It Now on an auction: some sellers add one. It stays until the first bid, sits at least
  // 30% over the starting bid (and over any reserve), and costs a bit more than the item is worth.
  // Its own hash again, so nothing else about the listing changes.
  let buyNow = 0;
  if (format === 'auction' && !isScam && rand01(WORLD_SEED, slot, gen, 0xb17a) < 0.22) {
    const want = Math.max(price * 1.3, reserve * 1.04, fair * (1.03 + rand01(WORLD_SEED, slot, gen, 0xb17b) * 0.3));
    buyNow = want < 100 ? Math.ceil(want) - 0.01 : Math.ceil(want / 5) * 5 - 0.01;
    if (buyNow < price * 1.3) buyNow = round2(Math.ceil(price * 130) / 100);
  }

  // ── Logistics
  const freeP = p === 'premium' ? 0.82 : p === 'scammer' ? 0.75 : p === 'flipper' ? 0.6 : 0.42;
  const free = r.chance(freeP);
  const vol = (item.dims[0] * item.dims[1] * item.dims[2]) / 1000;
  const shipping = free ? 0 : Math.min(149.99, Math.round(3.5 + item.weight * 1.7 + vol * 0.04) + 0.99);
  const speed = r.chance(p === 'premium' ? 0.42 : p === 'impatient' ? 0.3 : 0.12) ? 'expedited' : 'standard';
  const handlingMin = p === 'premium' ? r.int(1, 2) : p === 'scammer' ? r.int(1, 2) : p === 'honest' ? r.int(1, 4) : p === 'flipper' ? r.int(1, 3) : p === 'sketchy' ? r.int(3, 9) : r.int(2, 6);
  const retP = p === 'premium' ? 0.96 : p === 'honest' ? 0.62 : p === 'flipper' ? 0.5 : p === 'sketchy' ? 0.08 : p === 'scammer' ? 0.3 : 0.25;
  const returns = r.chance(retP) ? '30d' : 'none';
  let photos: number;
  let stockPhoto = false;
  if (p === 'premium') photos = r.int(7, 12);
  else if (p === 'honest') photos = r.int(4, 10);
  else if (p === 'flipper') photos = r.int(5, 10);
  else if (p === 'sketchy') {
    photos = r.int(0, 3);
    stockPhoto = photos === 0 || r.chance(0.4);
  } else if (p === 'scammer') {
    photos = isScam ? (r.chance(0.65) ? 0 : r.int(1, 2)) : r.int(2, 5);
    stockPhoto = photos === 0 || r.chance(0.5);
  } else photos = r.int(2, 8);
  if (photos === 0) stockPhoto = true;
  const promoted = r.chance(p === 'premium' ? 0.4 : p === 'flipper' ? 0.3 : p === 'scammer' ? 0.25 : 0.08);
  const refurbished = (topId === 'electronics' || topId === 'computers' || topId === 'video-games') && condition === 'LIKE_NEW' && (p === 'premium' || p === 'flipper') && r.chance(0.55);
  const acceptsOffers = format === 'bin' && r.chance(p === 'flipper' ? 0.6 : p === 'honest' ? 0.45 : p === 'premium' ? 0.25 : p === 'sketchy' ? 0.5 : p === 'scammer' ? 0.2 : 0.4);
  const floorF = p === 'premium' ? 0.9 : p === 'honest' ? 0.82 : p === 'flipper' ? 0.85 : p === 'sketchy' ? 0.76 : p === 'scammer' ? 0.6 : 0.8;
  const vague = p === 'scammer' ? r.chance(0.75) : p === 'sketchy' ? r.chance(0.55) : r.chance(0.06);

  const ratio = (price + shipping) / Math.max(1, fair);
  const attract = clamp(1.6 - ratio, 0.1, 1.5) * (photos > 3 ? 1.1 : 0.8) * (0.4 + item.demand);
  const watchersBase = Math.round(attract * r.float(0.5, 14) * (format === 'auction' ? 1.4 : 1));
  const viewsBase = Math.round((watchersBase + 1) * r.float(5, 18));

  // ── Bot-to-bot outcome for fixed price listings
  let soldAt: number | null = null;
  let soldPrice = 0;
  if (format === 'bin') {
    const pSell = clamp(1.45 - ratio, 0.03, 0.9) * (0.45 + item.demand * 0.55);
    if (r.chance(pSell)) {
      soldAt = Math.floor(start + cycle * Math.pow(r.next(), 0.5 + ratio));
      soldPrice = acceptsOffers && r.chance(0.35) ? round2(Math.max(price * floorF, price * r.float(0.86, 0.97))) : price;
    }
  }

  // ── A price cut: some sellers lower a fixed-price listing that hasn't sold partway through its
  // run (watchers get a "price drop" alert). Never below about 90% of the going rate all-in, so
  // it's a better price, not something to flip. Its own hash, like the sale above.
  let drop: Listing['drop'];
  if (format === 'bin' && wasPrice === 0 && !isScam && price >= 8 && rand01(WORLD_SEED, slot, gen, 0xd70a) < DROP_P[p]) {
    const at = Math.floor(start + (end - start) * (0.25 + rand01(WORLD_SEED, slot, gen, 0xd70b) * 0.45));
    const want = price * (1 - (0.06 + rand01(WORLD_SEED, slot, gen, 0xd70c) * 0.14)); // 6–20% off
    const lowest = Math.max(price * floorF, fair * 0.9 - shipping);
    const cut = want < 100 ? Math.floor(want) + 0.99 : Math.round(want / 5) * 5 - 0.01;
    if (cut >= lowest && cut < price * 0.97 && (soldAt === null || soldAt > at)) {
      drop = { at, price: round2(cut), from: price };
      if (soldAt !== null) soldPrice = Math.min(soldPrice, round2(cut));
    }
  }

  // ── A coupon code in the title: some sellers offer a few dollars off a fixed-price listing.
  // Never on a sale or a price cut, and never taking it under ~90% of the going rate all-in.
  // Its own hash; the title is built first so the listing's random stream is unchanged.
  let title = buildTitle(item, condition, p, disclosed, free, r);
  let coupon: Listing['coupon'];
  if (format === 'bin' && wasPrice === 0 && !drop && !isScam && price >= 15 && rand01(WORLD_SEED, slot, gen, 0xc0a1) < (COUPON_P[p] ?? 0)) {
    const off = Math.max(1, Math.min(50, Math.round(price * (0.05 + rand01(WORLD_SEED, slot, gen, 0xc0a2) * 0.05))));
    if (price - off >= fair * 0.9 - shipping) {
      const code = `${COUPON_WORDS[Math.floor(rand01(WORLD_SEED, slot, gen, 0xc0a3) * COUPON_WORDS.length)]}${off}`;
      coupon = { code, off };
      title = fitCouponText(title, couponText(code, off, 'code')).title;
    }
  }

  return {
    id: `${slot}-${gen}`,
    kind: 'bot',
    slot,
    gen,
    itemId: item.id,
    sellerId: seller.id,
    title,
    disclosed,
    condition,
    format,
    acceptsOffers,
    price,
    wasPrice,
    reserve,
    buyNow,
    shipping,
    speed,
    handlingMin,
    returns,
    start,
    end,
    photos,
    stockPhoto,
    promoted,
    promoRate: promoted ? r.pick([2, 4, 6, 8]) : 0,
    refurbished,
    watchersBase,
    viewsBase,
    truth,
    soldAt,
    soldPrice,
    floor: round2(price * floorF),
    descSeed: r.int(0, 2 ** 30),
    bidSeed: r.int(0, 2 ** 30),
    vague,
    ...(drop ? { drop } : {}),
    ...(coupon ? { coupon } : {}),
  };
}

const COUPON_P: Record<string, number> = { flipper: 0.12, impatient: 0.1, bargain: 0.08, honest: 0.06, sketchy: 0.05, lowballer: 0.05, premium: 0.04, collector: 0.04, scammer: 0 };
const COUPON_WORDS = ['SAVE', 'DEAL', 'GRAB', 'SNAG', 'TAKE', 'HELLO', 'THANKS', 'HAPPY'];

/** How likely each kind of seller is to cut the price of a listing that hasn't sold. */
const DROP_P: Record<string, number> = { impatient: 0.3, flipper: 0.22, bargain: 0.15, honest: 0.12, sketchy: 0.12, lowballer: 0.1, collector: 0.06, premium: 0.05, scammer: 0 };

/** Apply a listing's scheduled price cut once its time has come. True if the price changed now. */
function applyDrop(L: Listing, now: number): boolean {
  if (!L.drop || L.price === L.drop.price || now < L.drop.at) return false;
  L.price = L.drop.price;
  return true;
}

/** The live world of bot listings. Rolls slots forward as the sim clock advances. */
export class World {
  current: Listing[] = new Array(SLOT_COUNT);
  private cache = new Map<string, Listing>();
  private lastTick = 0;
  /** listing ids the player bought / reported / that otherwise left the market */
  removed = new Set<string>();

  init(now: number): void {
    for (let s = 0; s < SLOT_COUNT; s++) {
      this.current[s] = makeListing(s, genAt(s, now));
      applyDrop(this.current[s], now);
    }
    this.lastTick = now;
  }

  /** Advance to `now`. Returns listings that ended (sold or expired) and newly started ones. */
  tick(now: number): { ended: Listing[]; started: Listing[]; dropped: Listing[] } {
    const ended: Listing[] = [];
    const started: Listing[] = [];
    const dropped: Listing[] = [];
    const last = this.lastTick;
    for (let s = 0; s < SLOT_COUNT; s++) {
      let L = this.current[s];
      if (L.soldAt !== null && L.soldAt > last && L.soldAt <= now && !this.removed.has(L.id)) ended.push(L);
      if (now >= L.end) {
        if (L.format === 'auction' && !this.removed.has(L.id)) ended.push(L);
        else if (L.soldAt === null && !this.removed.has(L.id)) ended.push(L);
        const g = genAt(s, now);
        // if we skipped multiple generations (app was closed), just jump to the current one
        L = makeListing(s, g);
        this.current[s] = L;
        applyDrop(L, now);
        started.push(L);
      } else if (L.drop && this.isActive(L, now) && applyDrop(L, now)) dropped.push(L);
    }
    this.lastTick = now;
    return { ended, started, dropped };
  }

  get(id: string): Listing | null {
    const m = /^(\d+)-(-?\d+)$/.exec(id);
    if (!m) return null;
    const slot = Number(m[1]);
    const gen = Number(m[2]);
    if (slot < 0 || slot >= SLOT_COUNT) return null;
    const cur = this.current[slot];
    if (cur && cur.gen === gen) return cur;
    const hit = this.cache.get(id);
    if (hit) return hit;
    const L = makeListing(slot, gen);
    if (this.cache.size > 3000) this.cache.clear();
    this.cache.set(id, L);
    return L;
  }

  isActive(L: Listing, now: number): boolean {
    if (this.removed.has(L.id)) return false;
    if (now < L.start || now >= L.end) return false;
    if (L.soldAt !== null && L.soldAt <= now) return false;
    return true;
  }

  activeCount(now: number): number {
    let n = 0;
    for (let s = 0; s < SLOT_COUNT; s++) if (this.isActive(this.current[s], now)) n++;
    return n;
  }

  /** Previously ended listings (one generation back) for the "Sold / completed" view. */
  completed(now: number, filter?: (L: Listing) => boolean, limit = 4000): Listing[] {
    const out: Listing[] = [];
    for (let s = 0; s < SLOT_COUNT && out.length < limit; s++) {
      const cur = this.current[s];
      let L: Listing | null = null;
      if (cur.soldAt !== null && cur.soldAt <= now) L = cur;
      else {
        if (filter && !filter({ ...cur })) continue;
        L = this.get(`${s}-${cur.gen - 1}`);
      }
      if (L && (!filter || filter(L))) out.push(L);
    }
    return out;
  }
}

/** Final outcome of a bot listing that has ended: sold price or null. */
export function finalOutcome(L: Listing, now: number): { sold: boolean; price: number } {
  if (L.format === 'bin') return L.soldAt !== null && L.soldAt <= now ? { sold: true, price: L.soldPrice } : { sold: false, price: L.price };
  const s = auctionState(L, Math.max(now, L.end));
  return s.highBidder && s.reserveMet ? { sold: true, price: s.price } : { sold: false, price: s.price };
}

export function botCount(): number {
  return getBots().length;
}
