import { getCatalog, getItem } from '../catalog';
import { Rng, hashInts, WORLD_SEED } from '../lib/rng';
import { marketValue, DAY } from '../pricing/market';
import { useGame } from '../store/game';
import type { FeedbackEntry } from '../store/types';
import { feedbackComment } from './templates';
import { getBots, type Bot } from './botGen';

/*
 * Public reputation for bot members: a deterministic feedback history (consistent with
 * their score and % positive), detailed seller ratings and a summary — plus any real
 * feedback the player left them.
 */

export interface FeedbackSummary {
  positive: number;
  neutral: number;
  negative: number;
  /** last 12 months */
  recent: { positive: number; neutral: number; negative: number };
  stars: { described: number; communication: number; shippingTime: number; shippingCost: number };
}

export function feedbackSummary(bot: Bot): FeedbackSummary {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, 0xfe5));
  const total = Math.max(0, bot.feedbackScore);
  const pct = bot.positivePct / 100;
  const negNeu = Math.round((total * (1 - pct)) / Math.max(0.01, pct));
  const negative = Math.round(negNeu * r.float(0.55, 0.8));
  const neutral = Math.max(0, negNeu - negative);
  const positive = total + negative;
  const rf = r.float(0.25, 0.6);
  const p = bot.personality;
  const base = p === 'premium' ? 4.9 : p === 'honest' ? 4.8 : p === 'flipper' ? 4.7 : p === 'sketchy' ? 4.2 : p === 'scammer' ? 4.4 : 4.6;
  const s = (d: number) => Math.min(5, Math.max(1, Math.round((base + r.float(-0.15, 0.1) + d) * 10) / 10));
  // player-left feedback counts too
  const mine = useGame.getState().feedback.filter((f) => f.to === bot.id);
  const add = (k: FeedbackEntry['rating']) => mine.filter((f) => f.rating === k).length;
  return {
    positive: positive + add('positive'),
    neutral: neutral + add('neutral'),
    negative: negative + add('negative'),
    recent: {
      positive: Math.round(positive * rf) + add('positive'),
      neutral: Math.round(neutral * rf) + add('neutral'),
      negative: Math.round(negative * rf) + add('negative'),
    },
    stars: { described: s(0), communication: s(0.05), shippingTime: s(p === 'sketchy' ? -0.4 : 0), shippingCost: s(0.02) },
  };
}

/** Recent feedback entries received by a bot (generated + any the player left). */
export function botFeedback(bot: Bot, n: number, now: number, role: 'all' | 'seller' | 'buyer' = 'all'): FeedbackEntry[] {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, 0xfe6));
  const c = getCatalog();
  const bots = getBots();
  const out: FeedbackEntry[] = [];
  const pool = bot.storeCats.flatMap((t) => c.byTop.get(t) ?? []).concat(bot.interests.flatMap((t) => c.byTop.get(t) ?? []));
  let t = now - r.float(0.2, 3) * 3600000;
  const sellerShare = bot.sellerWeight > 0 ? 0.75 : 0.15;
  for (let i = 0; i < n * 2 && out.length < n; i++) {
    t -= r.float(0.3, 2.2) * DAY * (bot.feedbackScore > 2000 ? 0.15 : bot.feedbackScore > 300 ? 0.5 : 2);
    if (t < bot.joinDate) break;
    const asSeller = r.chance(sellerShare);
    if (role === 'seller' && !asSeller) continue;
    if (role === 'buyer' && asSeller) continue;
    const roll = r.next() * 100;
    const rating: FeedbackEntry['rating'] = roll < bot.positivePct ? 'positive' : roll < bot.positivePct + (100 - bot.positivePct) * 0.35 ? 'neutral' : 'negative';
    const itemId = pool.length ? pool[r.int(0, pool.length - 1)] : r.int(0, c.items.length - 1);
    const item = getItem(itemId);
    const from = bots[r.int(0, bots.length - 1)];
    out.push({
      id: `gfb${bot.idx}-${i}`,
      t,
      from: from.id,
      to: bot.id,
      role: asSeller ? 'seller' : 'buyer',
      rating,
      comment: feedbackComment(rating, asSeller ? 'seller' : 'buyer', hashInts(bot.idx, i, 77), from.tone),
      title: item.name,
      price: Math.round(marketValue(item, t) * r.float(0.5, 1.05) * 100) / 100,
    });
  }
  const mine = useGame.getState().feedback.filter((f) => f.to === bot.id && (role === 'all' || f.role === role));
  return [...mine, ...out].sort((a, b) => b.t - a.t).slice(0, n);
}
