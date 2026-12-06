import { Rng, hashInts, WORLD_SEED } from '../lib/rng';
import { CITIES, type City } from './locations';
import { TOP_CATEGORIES } from '../catalog/taxonomy';

export type Personality = 'bargain' | 'collector' | 'flipper' | 'impatient' | 'lowballer' | 'honest' | 'premium' | 'sketchy' | 'scammer';

export type Tone = 'formal' | 'casual' | 'emoji' | 'typo' | 'terse' | 'friendly' | 'grumpy';

export type SellerLevel = 'new' | 'below' | 'above' | 'top';

export const PERSONALITY_LABEL: Record<Personality, string> = {
  bargain: 'Bargain hunter',
  collector: 'Collector',
  flipper: 'Flipper',
  impatient: 'Impatient buyer',
  lowballer: 'Lowballer',
  honest: 'Honest seller',
  premium: 'Premium seller',
  sketchy: 'Sketchy seller',
  scammer: 'Scammer',
};

export interface Bot {
  id: string;
  idx: number;
  handle: string;
  realName: string;
  personality: Personality;
  tone: Tone;
  city: City;
  joinDate: number;
  feedbackScore: number;
  positivePct: number;
  sellerLevel: SellerLevel;
  /** weight for being picked as a listing seller (0 = never sells) */
  sellerWeight: number;
  storeCats: string[];
  interests: string[];
  /** willingness-to-pay multiplier vs fair value */
  budget: number;
  /** how quickly they react (minutes, sim time) */
  replyMins: number;
  storeName: string | null;
  bio: string;
  avatar: { hue: number; head: number; eyes: number; antenna: number; mouth: number; bg: number };
  /** some bots reply with a regional flavor */
  sinceYear: number;
}

export const BOT_COUNT = 2400;
const DAY = 86400000;
/**
 * Reference "now" for account ages: the start of the current day. Bot account ages are
 * stable within a day and new-account scammers stay "new" no matter when you play.
 */
export const REF_TIME = Math.floor(Date.now() / DAY) * DAY;

const FIRST = [
  'Rick',
  'Dana',
  'Marcus',
  'Priya',
  'Jules',
  'Tomás',
  'Kenji',
  'Aisha',
  'Brett',
  'Carmen',
  'Dmitri',
  'Elena',
  'Felix',
  'Gwen',
  'Hank',
  'Iris',
  'Jamal',
  'Kara',
  'Leo',
  'Mia',
  'Nico',
  'Olga',
  'Pete',
  'Quinn',
  'Rosa',
  'Sam',
  'Tara',
  'Uma',
  'Vic',
  'Wes',
  'Xena',
  'Yusuf',
  'Zoe',
  'Abby',
  'Ben',
  'Chloe',
  'Derek',
  'Erin',
  'Frank',
  'Gina',
  'Hugo',
  'Ivy',
  'Jake',
  'Kim',
  'Luis',
  'Maya',
  'Nate',
  'Omar',
  'Paige',
  'Raj',
  'Sofia',
  'Ty',
  'Val',
  'Will',
  'Yara',
  'Zack',
  'Andre',
  'Bianca',
  'Cole',
  'Deb',
  'Eli',
  'Fern',
  'Gus',
  'Hana',
  'Ike',
  'Jada',
  'Kurt',
  'Lena',
  'Moe',
  'Nina',
  'Otto',
  'Pam',
  'Ray',
  'Sue',
  'Ted',
  'Ursula',
  'Vince',
  'Wanda',
  'Xavier',
  'Yolanda',
  'Zeke',
  'Arlo',
  'Bea',
  'Cyrus',
  'Dot',
  'Ezra',
];
const LAST = [
  'Alvarez',
  'Bennett',
  'Chen',
  'Dubois',
  'Edwards',
  'Fischer',
  'Garcia',
  'Hughes',
  'Ibrahim',
  'Jensen',
  'Kowalski',
  'Lopez',
  'Murphy',
  'Nakamura',
  'Okafor',
  'Patel',
  'Quinn',
  'Rossi',
  'Schmidt',
  'Tanaka',
  'Underwood',
  'Vasquez',
  'Walsh',
  'Xu',
  'Young',
  'Zimmerman',
  'Brooks',
  'Carter',
  'Diaz',
  'Ellis',
  'Foster',
  'Grant',
  'Hayes',
  'Irwin',
  'Jordan',
  'Khan',
  'Larsen',
  'Moreno',
  'Novak',
  'Ortiz',
  'Price',
  'Reyes',
  'Silva',
  'Torres',
  'Vega',
  'Webb',
  'Yates',
  'Abbott',
  'Baker',
  'Cruz',
  'Dawson',
  'Erikson',
  'Flores',
  'Gupta',
  'Holt',
  'Ito',
];
const ADJ = [
  'retro',
  'vintage',
  'lucky',
  'rad',
  'shiny',
  'mint',
  'grumpy',
  'happy',
  'cosmic',
  'neon',
  'turbo',
  'rusty',
  'golden',
  'silent',
  'swift',
  'crispy',
  'dusty',
  'mighty',
  'sneaky',
  'cozy',
  'pixel',
  'electric',
  'hidden',
  'odd',
  'prime',
  'lazy',
  'brave',
  'clever',
  'frosty',
  'wild',
];
const NOUN = [
  'finds',
  'deals',
  'vault',
  'treasures',
  'gamer',
  'collector',
  'flips',
  'garage',
  'attic',
  'kicks',
  'cards',
  'bargains',
  'outlet',
  'stash',
  'goods',
  'emporium',
  'trader',
  'hunter',
  'shack',
  'depot',
  'loot',
  'barn',
  'corner',
  'closet',
  'gear',
  'bits',
  'resale',
  'market',
  'crate',
];
const STORE_A = [
  'Northside',
  'Bluewater',
  'Summit',
  'Harbor',
  'Redwood',
  'Ironbridge',
  'Lakeside',
  'Copper Creek',
  'Maple Street',
  'Golden Gate',
  'Pioneer',
  'Silver Lining',
  'Brightline',
  'Oak & Ember',
  'Westfield',
];
const STORE_B = [
  'Tech Outlet',
  'Collectibles',
  'Resale Co.',
  'Trading Post',
  'Supply',
  'Exchange',
  'Goods',
  'Vault',
  'Outfitters',
  'Gallery',
  'Emporium',
  'Direct',
  'Liquidators',
  'Kicks',
  'Cards & Comics',
];

const BIO: Record<Personality, string[]> = {
  bargain: ['Always hunting for a good deal. Fast payer.', 'If it’s underpriced, I’ve probably watched it.', 'Thrift-store brain, online wallet.'],
  collector: ['Lifelong collector. I care about condition and provenance.', 'Building the collection one piece at a time.', 'Completionist. Graded > raw, always.'],
  flipper: ['Buy low, sell fair. Everything tested before relisting.', 'Full-time reseller. Weekend garage-sale warrior.', 'I flip electronics and sneakers. Ask me anything.'],
  impatient: ['I want it yesterday. Buy It Now is my love language.', 'Fast shipping matters more to me than price.', 'If it ships today, I’m in.'],
  lowballer: ['Every price is negotiable.', 'Send me your best price. No, your BEST price.', 'Offers only. Cash is king.'],
  honest: ['Honest descriptions, real photos, careful packing.', 'Small seller, big care. Questions welcome!', 'Decluttering a lifetime of stuff. Described accurately.'],
  premium: [
    'Authorized-style reseller with a 30-day return policy and same-day shipping.',
    'Professional seller. Every item inspected, photographed and double-boxed.',
    'Top Rated for years. Customer service first.',
  ],
  sketchy: ['Selling stuff. Ships when it ships.', 'No returns. Read the listing.', 'Liquidation lots, sold as-is.'],
  scammer: ['New to BotBay! Great prices!!', 'Moving overseas — everything must go cheap', 'Brand new items, best prices, fast fast shipping'],
};

const MIX: [Personality, number][] = [
  ['honest', 26],
  ['premium', 10],
  ['flipper', 12],
  ['collector', 12],
  ['bargain', 14],
  ['impatient', 9],
  ['lowballer', 9],
  ['sketchy', 5],
  ['scammer', 3],
];

const TONES_BY: Record<Personality, Tone[]> = {
  bargain: ['casual', 'terse', 'friendly', 'typo'],
  collector: ['formal', 'friendly', 'casual'],
  flipper: ['casual', 'terse', 'emoji', 'friendly'],
  impatient: ['terse', 'casual', 'grumpy'],
  lowballer: ['terse', 'casual', 'typo', 'grumpy'],
  honest: ['friendly', 'formal', 'casual', 'emoji'],
  premium: ['formal', 'friendly'],
  sketchy: ['typo', 'terse', 'grumpy', 'casual'],
  scammer: ['emoji', 'typo', 'friendly'],
};

function pickCity(r: Rng): City {
  return r.weighted(
    CITIES,
    CITIES.map((c) => c.w),
  );
}

let _bots: Bot[] | null = null;
let _byId: Map<string, Bot> | null = null;
let _sellerTable: { ids: number[]; cum: Float64Array; total: number } | null = null;

export function getBots(): Bot[] {
  if (_bots) return _bots;
  const bots: Bot[] = [];
  const usedHandles = new Set<string>();
  const tops = TOP_CATEGORIES.map((t) => t.id);
  for (let i = 0; i < BOT_COUNT; i++) {
    const r = new Rng(hashInts(WORLD_SEED, 0xb07, i));
    const personality = r.weighted(
      MIX.map((m) => m[0]),
      MIX.map((m) => m[1]),
    );
    const first = r.pick(FIRST);
    const last = r.pick(LAST);
    let handle: string;
    let storeName: string | null = null;
    const style = r.int(0, 5);
    if (personality === 'premium' || (personality === 'honest' && r.chance(0.2))) {
      storeName = `${r.pick(STORE_A)} ${r.pick(STORE_B)}`;
      handle = storeName
        .toLowerCase()
        .replace(/&/g, 'and')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/-+$/, '');
    } else if (style === 0) handle = `${r.pick(ADJ)}_${r.pick(NOUN)}${r.int(1, 99)}`;
    else if (style === 1) handle = `${first.toLowerCase()}${last.toLowerCase()}${r.int(0, 9)}`;
    else if (style === 2) handle = `${first.toLowerCase()}s_${r.pick(NOUN)}`;
    else if (style === 3) handle = `${r.pick(ADJ)}${r.pick(NOUN)}`;
    else if (style === 4) handle = `${first.toLowerCase()}.${last.toLowerCase().slice(0, 3)}${r.int(10, 2025)}`;
    else handle = `the${r.pick(ADJ)}${first.toLowerCase()}`;
    if (personality === 'scammer' && r.chance(0.6)) handle = `${r.pick(['best', 'top', 'mega', 'cheap', 'super'])}${r.pick(['deals', 'store', 'shop', 'sales'])}${r.int(1000, 99999)}`;
    while (usedHandles.has(handle)) handle = handle + r.int(0, 9);
    usedHandles.add(handle);

    let ageDays: number;
    let feedbackScore: number;
    let positivePct: number;
    switch (personality) {
      case 'premium':
        ageDays = r.int(1500, 8000);
        feedbackScore = Math.round(r.logNormal(4000, 0.9));
        positivePct = r.float(99.4, 100);
        break;
      case 'honest':
        ageDays = r.int(300, 7000);
        feedbackScore = Math.round(r.logNormal(380, 1));
        positivePct = r.float(98.6, 100);
        break;
      case 'flipper':
        ageDays = r.int(200, 4000);
        feedbackScore = Math.round(r.logNormal(900, 0.9));
        positivePct = r.float(98.2, 99.9);
        break;
      case 'sketchy':
        ageDays = r.int(60, 2500);
        feedbackScore = Math.round(r.logNormal(120, 0.9));
        positivePct = r.float(90.5, 97.4);
        break;
      case 'scammer':
        if (r.chance(0.75)) {
          ageDays = r.int(1, 40);
          feedbackScore = r.int(0, 6);
          positivePct = feedbackScore === 0 ? 0 : r.chance(0.6) ? 100 : r.float(70, 95);
        } else {
          // dormant account that suddenly lists high-value items
          ageDays = r.int(700, 4000);
          feedbackScore = r.int(3, 30);
          positivePct = r.float(80, 100);
        }
        break;
      default:
        ageDays = r.int(30, 6000);
        feedbackScore = Math.round(r.logNormal(60, 1.1));
        positivePct = r.float(97, 100);
    }
    positivePct = Math.round(positivePct * 10) / 10;
    if (feedbackScore === 0) positivePct = 0;
    let sellerLevel: SellerLevel = 'above';
    if (ageDays < 90 || feedbackScore < 10) sellerLevel = 'new';
    else if (positivePct < 97) sellerLevel = 'below';
    else if (feedbackScore > 500 && positivePct >= 99.3 && (personality === 'premium' || personality === 'honest' || personality === 'flipper')) sellerLevel = 'top';

    const sellerWeight =
      personality === 'premium'
        ? 6
        : personality === 'honest'
          ? 3
          : personality === 'flipper'
            ? 4
            : personality === 'sketchy'
              ? 2.4
              : personality === 'scammer'
                ? 2.2
                : personality === 'collector'
                  ? 0.5
                  : 0.25;
    const nCats = personality === 'premium' ? r.int(1, 2) : r.int(1, 3);
    const storeCats = r.pickN(tops, nCats);
    const interests = r.pickN(tops, r.int(2, 5));
    if (!interests.includes(storeCats[0]) && r.chance(0.5)) interests.push(storeCats[0]);
    const budget =
      personality === 'collector'
        ? r.float(1.0, 1.25)
        : personality === 'impatient'
          ? r.float(1.02, 1.18)
          : personality === 'bargain'
            ? r.float(0.7, 0.88)
            : personality === 'lowballer'
              ? r.float(0.55, 0.75)
              : personality === 'flipper'
                ? r.float(0.62, 0.8)
                : r.float(0.85, 1.05);
    const replyMins =
      personality === 'premium'
        ? r.float(0.3, 1.5)
        : personality === 'scammer'
          ? r.float(0.2, 1)
          : personality === 'impatient'
            ? r.float(0.2, 0.8)
            : personality === 'sketchy'
              ? r.float(2, 8)
              : r.float(0.5, 4);
    bots.push({
      id: `b${i.toString().padStart(4, '0')}`,
      idx: i,
      handle,
      realName: `${first} ${last}`,
      personality,
      tone: r.pick(TONES_BY[personality]),
      city: pickCity(r),
      joinDate: REF_TIME - ageDays * DAY - r.int(0, DAY),
      feedbackScore,
      positivePct,
      sellerLevel,
      sellerWeight,
      storeCats,
      interests,
      budget,
      replyMins,
      storeName,
      bio: r.pick(BIO[personality]),
      avatar: { hue: r.int(0, 359), head: r.int(0, 3), eyes: r.int(0, 4), antenna: r.int(0, 3), mouth: r.int(0, 4), bg: r.int(0, 3) },
      sinceYear: new Date(REF_TIME - ageDays * DAY).getUTCFullYear(),
    });
  }
  _bots = bots;
  return bots;
}

export function getBot(id: string): Bot | undefined {
  if (!_byId) _byId = new Map(getBots().map((b) => [b.id, b]));
  return _byId.get(id);
}

/** Weighted seller pick (deterministic given r). Optionally restricted to a category. */
export function pickSeller(r: Rng): Bot {
  if (!_sellerTable) {
    const bots = getBots();
    const ids: number[] = [];
    const cum: number[] = [];
    let total = 0;
    for (const b of bots) {
      if (b.sellerWeight <= 0) continue;
      total += b.sellerWeight;
      ids.push(b.idx);
      cum.push(total);
    }
    _sellerTable = { ids, cum: Float64Array.from(cum), total };
  }
  const t = _sellerTable;
  const x = r.next() * t.total;
  let lo = 0;
  let hi = t.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t.cum[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return getBots()[t.ids[lo]];
}

export function botsInterestedIn(topId: string): Bot[] {
  return getBots().filter((b) => b.interests.includes(topId));
}

export function accountAgeDays(bot: Bot, now: number): number {
  return Math.max(0, Math.floor((now - bot.joinDate) / DAY));
}
