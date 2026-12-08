import { getItem, getCatalog, CONDITION_LABEL, getSpecifics } from '../catalog';
import type { Condition } from '../catalog/types';
import { getBot } from '../bots/botGen';
import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import { useGame, simNow, notify, toast, gameSalt, START_WALLET } from '../store/game';
import { fairValue, MIN } from '../pricing/market';
import type { FeedbackEntry, InventoryItem, Purchase, SellForm } from '../store/types';
import { SCAM_LABEL } from '../sim/types';
import { ME } from '../sim/auction';
import { emptySellForm } from '../sell/sell';
import { suggestPrice } from '../pricing/engine';
import { feedbackComment } from '../bots/templates';
import { GRADER, gradeFactor, gradeName, gradeTag, gradedTitle, scaleRange } from '../pricing/grades';
import { botMessage } from '../sim/actions';

/** What the player actually received (the hidden truth, revealed on unboxing). */
export function revealedItem(p: Purchase) {
  const item = getItem(p.truth.wrongItemId ?? p.itemId);
  return { item, condition: p.truth.condition, scam: p.truth.scam, missing: p.truth.missing, broken: p.truth.broken };
}

/** A plain-language verdict shown after unboxing. */
export function unboxVerdict(p: Purchase): { tone: 'good' | 'warn' | 'bad'; title: string; body: string } {
  const t = p.truth;
  if (t.scam === 'bricks') return { tone: 'bad', title: 'It’s… a box of bricks.', body: 'You’ve been scammed. Open a return: the BotBay Guarantee protects you.' };
  if (t.scam === 'empty') return { tone: 'bad', title: 'The box is empty.', body: 'Nothing inside but packing material. Report it: you’re covered by the BotBay Guarantee.' };
  if (t.scam === 'printout') return { tone: 'bad', title: 'It’s a printed photo of the item.', body: 'The “item” is a sheet of paper with a picture on it. Classic scam. Open a return.' };
  if (t.scam === 'knockoff') return { tone: 'bad', title: 'This looks counterfeit.', body: 'Sloppy logo, cheap materials, wrong weight. It’s a knockoff. Open a “counterfeit” return.' };
  if (t.scam === 'wrong_model') return { tone: 'bad', title: 'Wrong model!', body: `You received a ${getItem(t.wrongItemId ?? p.itemId).name}, not what you ordered.` };
  if (t.scam === 'downgrade') return { tone: 'bad', title: 'Way worse than described.', body: `Listed as “${CONDITION_LABEL[p.condition]}” but it’s really “${CONDITION_LABEL[t.condition]}”.` };
  if (t.broken && p.condition !== 'PARTS') return { tone: 'bad', title: 'It doesn’t power on.', body: 'The seller didn’t list it for parts. You can return it as “Doesn’t work”.' };
  const undisclosed = t.missing.filter((m) => !p.disclosed.includes(m));
  if (t.condition !== p.condition && t.mistaken)
    return {
      tone: 'warn',
      title: 'Not quite as described.',
      body: `The seller probably misjudged it: it’s “${CONDITION_LABEL[t.condition]}” rather than “${CONDITION_LABEL[p.condition]}”. You can keep it or return it.`,
    };
  if (undisclosed.length) return { tone: 'warn', title: 'Something’s missing.', body: `No ${undisclosed.join(', ')} in the box, and the listing didn’t mention it.` };
  if (t.missing.length) return { tone: 'good', title: 'As described.', body: `Missing ${t.missing.join(', ')}, as the seller disclosed. Everything else checks out.` };
  return { tone: 'good', title: 'Exactly as described!', body: p.auth ? 'Verified by the Authenticity Guarantee and matches the listing. Enjoy!' : 'Matches the listing. Nice buy!' };
}

export function markUnboxed(purchaseId: string): void {
  const p = useGame.getState().purchases.find((x) => x.id === purchaseId);
  if (!p || p.unboxed) return;
  useGame.setState((s) => {
    const x = s.purchases.find((y) => y.id === purchaseId)!;
    x.unboxed = true;
    s.stats.unboxed += 1;
    if (x.truth.scam) s.stats.scamsFallenFor += 1;
  });
}

/** "Confirm & keep": the item enters inventory with its TRUE condition. */
export function keepPurchase(purchaseId: string, quiet = false): string | null {
  const now = simNow();
  const st = useGame.getState();
  const p = st.purchases.find((x) => x.id === purchaseId);
  if (!p) return null;
  if (p.invId) return p.invId;
  const actualId = p.truth.wrongItemId ?? p.itemId;
  const actual = getItem(actualId);
  const refunded = st.cases.find((c) => c.id === p.caseId && c.status === 'closed_buyer_kept')?.refundAmount ?? 0;
  const inv: InventoryItem = {
    id: `inv${purchaseId}`,
    itemId: p.itemId,
    condition: p.truth.condition,
    missing: [...p.truth.missing],
    scam: p.truth.scam,
    wrongItemId: p.truth.wrongItemId,
    broken: p.truth.broken,
    costBasis: Math.max(0, Math.round((p.price + p.shipping - refunded) * 100) / 100),
    acquiredAt: now,
    source: 'purchase',
    purchaseId,
    title:
      p.truth.scam === 'knockoff'
        ? `${actual.name} (replica)`
        : p.truth.scam === 'bricks'
          ? 'Box of bricks'
          : p.truth.scam === 'empty'
            ? 'Empty retail box'
            : p.truth.scam === 'printout'
              ? `Printed photo of a ${actual.model}`
              : actual.name,
  };
  useGame.setState((s) => {
    s.inventory.unshift(inv);
    const x = s.purchases.find((y) => y.id === purchaseId)!;
    x.invId = inv.id;
    if (x.decision === 'none' || x.decision === 'return_open') x.decision = 'kept';
  });
  if (!quiet) toast('Added to your inventory', inv.title, 'success', '/my/inventory');
  return inv.id;
}

/** Trim a title to the 80-character limit at a word boundary. */
export function fitTitle(t: string, max = 80): string {
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const i = cut.lastIndexOf(' ');
  return (i > 40 ? cut.slice(0, i) : t.slice(0, max)).replace(/[\s,(-]+$/, '');
}

export function invItemFor(id: string): InventoryItem | undefined {
  return useGame.getState().inventory.find((i) => i.id === id);
}

/** Prefill the sell form from an inventory item (the player decides how to describe it). */
export function sellFormFromInventory(inv: InventoryItem): SellForm {
  const f = emptySellForm();
  const itemId = inv.wrongItemId ?? inv.itemId;
  const item = getItem(itemId);
  f.invId = inv.id;
  f.itemId = itemId;
  f.categoryId = item.categoryId;
  f.title = fitTitle(inv.scam === 'bricks' || inv.scam === 'empty' || inv.scam === 'printout' ? inv.title : item.name);
  f.condition = inv.condition;
  f.specifics = getSpecifics(item).slice(0, 8);
  const sp = scaleRange(suggestPrice(item, inv.condition, simNow()), gradeFactor(inv));
  f.price = String(Math.round(sp.mid));
  f.startPrice = String(Math.max(1, Math.round(sp.mid * 0.6)));
  f.description = inv.missing.length ? `Missing: ${inv.missing.join(', ')}.` : '';
  // a graded item: the grade goes in the title, the item specifics and the description
  const g = inv.grade?.authentic ? inv.grade : null;
  if (g) {
    f.title = gradedTitle(f.title, g.score);
    const graded: [string, string][] = [
      ['Graded', `${gradeTag(g.score)} (${gradeName(g.score)})`],
      ['Certification number', g.cert],
    ];
    f.specifics = [...graded, ...f.specifics].slice(0, 10);
    f.description = `Graded ${gradeTag(g.score)} (${gradeName(g.score)}) by ${GRADER.name}, certification #${g.cert}. Sealed in the grader’s case.${f.description ? ' ' + f.description : ''}`;
  }
  return f;
}

export function scamLabel(inv: InventoryItem): string | null {
  return inv.scam ? SCAM_LABEL[inv.scam] : null;
}

/* ───────────────────────── feedback ───────────────────────── */

export function leaveSellerFeedback(purchaseId: string, rating: FeedbackEntry['rating'], comment: string, stars: NonNullable<FeedbackEntry['stars']>): void {
  const now = simNow();
  const p = useGame.getState().purchases.find((x) => x.id === purchaseId);
  if (!p || p.feedbackLeft) return;
  useGame.setState((s) => {
    s.feedback.unshift({
      id: `fbme${purchaseId}`,
      purchaseId,
      t: now,
      from: ME,
      to: p.sellerId,
      role: 'seller',
      rating,
      stars,
      comment: comment.trim() || feedbackComment(rating, 'seller', hashStr(purchaseId)),
      title: p.title,
      price: p.price,
    });
    s.purchases.find((y) => y.id === purchaseId)!.feedbackLeft = true;
  });
  toast('Thanks for your feedback!', undefined, 'success');
  const b = getBot(p.sellerId);
  if (!b) return;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(purchaseId), gameSalt(), 0xfb2));
  if (rating === 'negative') {
    const text =
      b.personality === 'scammer' || b.personality === 'sketchy'
        ? r.pick(['Why negative?? Remove it now.', 'You will regret this feedback.', 'I sent exactly what was listed. Remove the negative.'])
        : r.pick(['I’m sorry you had a bad experience. Please open a return and I’ll make it right.', 'Sorry about this — I’d like to fix it. Can we sort out a return?']);
    setTimeout(() => botMessage(b.id, text, p.listingId, `Feedback: ${p.title}`), 3000 + r.int(0, 5000));
  }
}

/**
 * Once a purchase is delivered, its seller may leave buyer feedback for the player: most
 * honest sellers do, a little later; sketchy ones and scammers rarely bother.
 */
export function scheduleSellerFeedback(p: Purchase, now: number): void {
  if (p.feedbackFromSeller || p.sellerFeedbackAt) return;
  const b = getBot(p.sellerId);
  if (!b) return;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(p.id), gameSalt(), 0x5fb));
  const per = b.personality;
  const chance = per === 'scammer' ? 0.05 : per === 'sketchy' ? 0.25 : per === 'premium' ? 0.92 : per === 'honest' ? 0.8 : 0.6;
  if (!r.chance(chance)) return;
  useGame.setState((s) => {
    const x = s.purchases.find((y) => y.id === p.id);
    if (x && !x.feedbackFromSeller) x.sellerFeedbackAt = now + r.float(1, 20) * MIN;
  });
}

/** The seller leaves positive buyer feedback for the player: once per purchase, never for a return. */
export function sellerLeavesBuyerFeedback(purchaseId: string): void {
  const p = useGame.getState().purchases.find((y) => y.id === purchaseId);
  if (!p || p.feedbackFromSeller) return;
  const b = getBot(p.sellerId);
  if (!b) return;
  const now = simNow();
  const id = `fbs${p.id}`;
  let added = false;
  useGame.setState((s) => {
    const x = s.purchases.find((y) => y.id === p.id);
    if (!x || x.feedbackFromSeller) return;
    x.feedbackFromSeller = true;
    x.sellerFeedbackAt = undefined;
    // a buyer who opened a return or a claim doesn't get glowing feedback
    if (x.caseId || x.decision === 'returned' || x.decision === 'refunded' || x.decision === 'return_open') return;
    if (s.feedback.some((f) => f.id === id)) return;
    s.feedback.unshift({
      id,
      t: now,
      from: b.id,
      to: ME,
      role: 'buyer',
      rating: 'positive',
      comment: feedbackComment('positive', 'buyer', hashStr(p.id), b.tone),
      title: p.title,
      price: p.price,
      purchaseId: p.id,
    });
    added = true;
  });
  if (added) notify('feedback', `${b.handle} left you positive feedback as a buyer`, `For your purchase: ${p.title}`, '/my/feedback?tab=received&as=buyer', { toast: false });
}

/* ───────────────────────── starter closet ───────────────────────── */

const CLOSET_CONDITIONS: Condition[] = ['NEW_OTHER', 'LIKE_NEW', 'USED', 'USED', 'FAIR'];

/**
 * A handful of things the player already owns when they start: something to sell on day one.
 * Deterministic per save (seeded by the game's creation time), modest value, varied categories.
 */
/** How many items from the player's closet start in their inventory. */
export const CLOSET_COUNT = 6;

export function seedCloset(count = CLOSET_COUNT): void {
  const st = useGame.getState();
  if (st.inventory.some((i) => i.source === 'closet')) return;
  const items = getCatalog().items;
  const r = new Rng(hashInts(WORLD_SEED, Math.floor(st.createdAt / 1000), 0xc105e7));
  const now = simNow();
  const picked: InventoryItem[] = [];
  const usedTops = new Set<string>();
  for (let guard = 0; picked.length < count && guard < 5000; guard++) {
    const it = items[r.int(0, items.length - 1)];
    if (it.baseValue < 12 || it.baseValue > 180 || usedTops.has(it.topId)) continue;
    usedTops.add(it.topId);
    const condition = r.pick(CLOSET_CONDITIONS);
    picked.push({
      id: `invc${picked.length + 1}_${now.toString(36)}`,
      itemId: it.id,
      condition,
      missing: [],
      scam: null,
      wrongItemId: null,
      broken: false,
      costBasis: 0,
      acquiredAt: now,
      source: 'closet',
      title: it.name,
    });
  }
  useGame.setState((s) => {
    s.inventory.push(...picked);
    s.stats.startWorth = startingWorth(picked);
  });
}

/** The wallet you start with plus the fair value of your closet when the game began. */
export function startingWorth(closet: InventoryItem[]): number {
  const v = closet.reduce((a, i) => a + fairValue(getItem(i.itemId), i.condition, i.acquiredAt), 0);
  return Math.round((START_WALLET + v) * 100) / 100;
}
