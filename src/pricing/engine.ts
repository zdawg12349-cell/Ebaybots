import { Rng, clamp } from '../lib/rng';
import type { Condition, ItemType } from '../catalog/types';
import type { Bot } from '../bots/botGen';
import { DAY, fairValue, round2 } from './market';
import { compStats, conditionGroup, marketHistory } from './history';

/**
 * The bot pricing brain. Values any listing (the player's or a bot's) from observable
 * signals only — bots never see the hidden truth.
 */

export interface ListingSignals {
  item: ItemType;
  condition: Condition;
  title: string;
  description: string;
  photos: number;
  stockPhoto: boolean;
  sellerFeedback: number;
  sellerPct: number;
  sellerAgeDays: number;
  shipping: number;
  returns: 'none' | '30d';
  now: number;
  /** number of competing active listings for the same item type */
  competition: number;
  listedAt: number;
}

export interface Factor {
  label: string;
  mult: number;
}

export interface Valuation {
  comps: number;
  fair: number;
  value: number;
  factors: Factor[];
  /** 0..1 how suspicious the listing looks */
  risk: number;
  /**
   * The most a comparison shopper pays for the item itself, because the same thing is (or just
   * was) on Daily Deals for less. Unset when no deal weighs on the price.
   */
  cap?: number;
}

/** How far above a deal's price a buyer will still go, for convenience or impatience. */
const CAP_SLACK: Record<string, number> = { impatient: 1.05, collector: 1.03, premium: 1.02 };

const KEYWORDS: [RegExp, number, string][] = [
  [/\bsealed\b/i, 1.06, '“sealed” in the text'],
  [/\btested\b/i, 1.04, '“tested” in the text'],
  [/\bworking\b|\bworks (great|perfect)/i, 1.03, 'says it works'],
  [/\bmint\b/i, 1.03, '“mint”'],
  [/\bwarranty\b/i, 1.05, 'mentions warranty'],
  [/\b(original|w\/) box\b/i, 1.02, 'original box'],
  [/\bsmoke[- ]free\b/i, 1.01, 'smoke-free home'],
  [/\bread\b/i, 0.88, '“READ” warning'],
  [/\bcrack(ed)?\b/i, 0.75, '“cracked”'],
  [/\bbroken\b/i, 0.7, '“broken”'],
  [/\bas[- ]is\b/i, 0.85, '“as is”'],
  [/\bno (cable|charger|controller|box|battery|remote|papers|case|lens cap)\b|\bmissing\b/i, 0.9, 'missing accessories'],
  [/\bfor parts\b|\brepair\b/i, 0.82, '“parts/repair”'],
  [/\b(replica|fake|knock ?off|inspired)\b/i, 0.35, 'replica wording'],
  [/l@@k/i, 0.97, '“L@@K” spam'],
  [/\bdent(ed)?\b|\bscratche?s?\b/i, 0.95, 'mentions scratches/dents'],
];

/** All the positive selling words together can add at most this much to what bots will pay. */
export const MAX_KEYWORD_BOOST = 1.08;

const compCache = new Map<string, number>();

/** Average sold price over the last 30 days for this item + condition group. */
export function recentComps(item: ItemType, condition: Condition, now: number): number {
  const group = conditionGroup(condition);
  const key = `${item.id}:${group}:${Math.floor(now / DAY)}`;
  const hit = compCache.get(key);
  if (hit !== undefined) return hit;
  const sales = marketHistory(item, now - 30 * DAY, now, now).filter((s) => conditionGroup(s.cond) === group);
  const st = compStats(sales);
  const v = st.count >= 2 ? st.median : fairValue(item, condition, now);
  if (compCache.size > 5000) compCache.clear();
  compCache.set(key, v);
  return v;
}

export function valueListing(sig: ListingSignals): Valuation {
  const fair = fairValue(sig.item, sig.condition, sig.now);
  const comps = recentComps(sig.item, sig.condition, sig.now);
  // blend model value and comps so the bots react to the actual market
  let value = fair * 0.5 + comps * 0.5;
  const factors: Factor[] = [];
  const text = `${sig.title} ${sig.description}`;
  // Selling words: buyers give a little credit for them, but only when they fit the stated
  // condition, and only so much in total. Stuffing a description with buzzwords looks spammy.
  let boost = 1;
  let buzz = 0;
  for (const [re, mult, label] of KEYWORDS) {
    if (!re.test(text)) continue;
    if (mult > 1) {
      if (sig.condition === 'PARTS') continue;
      if (/sealed/.test(label) && sig.condition !== 'NEW_IN_BOX') continue;
      if (/mint/.test(label) && !(sig.condition === 'NEW_IN_BOX' || sig.condition === 'NEW_OTHER' || sig.condition === 'LIKE_NEW')) continue;
      buzz++;
      const room = MAX_KEYWORD_BOOST / boost;
      if (room <= 1.0005) continue;
      const m = Math.min(mult, room);
      boost *= m;
      factors.push({ label, mult: Math.round(m * 1000) / 1000 });
    } else factors.push({ label, mult });
  }
  if (buzz > 4) factors.push({ label: 'keyword-stuffed description', mult: 0.96 });
  // photos
  if (sig.photos === 0) factors.push({ label: sig.stockPhoto ? 'stock photo only' : 'no photos', mult: 0.82 });
  else if (sig.photos === 1) factors.push({ label: 'only 1 photo', mult: 0.92 });
  else if (sig.photos <= 3) factors.push({ label: 'few photos', mult: 0.97 });
  else if (sig.photos >= 8) factors.push({ label: 'lots of photos', mult: 1.02 });
  if (sig.stockPhoto && sig.photos > 0) factors.push({ label: 'uses a stock photo', mult: 0.95 });
  // seller trust
  if (sig.sellerFeedback < 10) factors.push({ label: 'seller has little feedback', mult: 0.92 });
  if (sig.sellerPct > 0 && sig.sellerPct < 97) factors.push({ label: 'seller below 97% positive', mult: 0.93 });
  if (sig.sellerFeedback > 500 && sig.sellerPct >= 99.5) factors.push({ label: 'highly rated seller', mult: 1.03 });
  if (sig.sellerAgeDays < 30) factors.push({ label: 'brand-new account', mult: 0.94 });
  // policy
  if (sig.returns === '30d') factors.push({ label: '30-day returns', mult: 1.04 });
  // description quality
  if (sig.description.trim().length < 40) factors.push({ label: 'very short description', mult: 0.95 });
  else if (sig.description.length > 220) factors.push({ label: 'detailed description', mult: 1.02 });
  // scarcity
  if (sig.competition <= 1) factors.push({ label: 'rare — few others listed', mult: 1.06 });
  else if (sig.competition > 12) factors.push({ label: 'lots of competing listings', mult: 0.95 });
  // timing: weekend & evening listings get a little more attention
  const d = new Date(sig.listedAt);
  const dow = d.getUTCDay();
  if (dow === 0 || dow === 6) factors.push({ label: 'listed on a weekend', mult: 1.02 });
  for (const f of factors) value *= f.mult;
  value -= sig.shipping * 0.9;
  // risk: big discount on a high-value item + weak seller signals
  let risk = 0;
  if (sig.sellerAgeDays < 30 && sig.condition === 'NEW_IN_BOX') risk += 0.25;
  if (sig.photos === 0) risk += 0.2;
  if (sig.sellerFeedback < 5) risk += 0.15;
  if (sig.description.trim().length < 40) risk += 0.1;
  return { comps: round2(comps), fair: round2(fair), value: round2(Math.max(0.5, value)), factors, risk: clamp(risk, 0, 1) };
}

/** A specific bot's maximum price for a listing (with personality noise). */
export function willingnessToPay(bot: Bot, v: Valuation, r: Rng, inInterests: boolean): number {
  let wtp = v.value * bot.budget * Math.exp(r.normal(0, 0.08));
  if (inInterests && bot.personality === 'collector') wtp *= 1.08;
  if (bot.personality === 'bargain' && v.risk > 0.4) wtp *= 0.85;
  if ((bot.personality === 'collector' || bot.personality === 'impatient') && v.risk > 0.4) wtp *= 0.8;
  // nobody pays much more than they could get the same thing for on Daily Deals
  if (v.cap !== undefined) wtp = Math.min(wtp, v.cap * (CAP_SLACK[bot.personality] ?? 1.01));
  return round2(Math.max(0, wtp));
}

/** Suggested list price for the player: comps-based with condition adjustment. */
export function suggestPrice(item: ItemType, condition: Condition, now: number): { low: number; mid: number; high: number; quick: number } {
  const comps = recentComps(item, condition, now);
  const fair = fairValue(item, condition, now);
  const mid = comps * 0.6 + fair * 0.4;
  return { low: round2(mid * 0.85), mid: round2(mid), high: round2(mid * 1.15), quick: round2(mid * 0.8) };
}
