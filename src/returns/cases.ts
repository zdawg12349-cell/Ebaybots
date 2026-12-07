import { CONDITION_RANK, getItem } from '../catalog';
import { getBot } from '../bots/botGen';
import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import { MIN, round2 } from '../pricing/market';
import { useGame, simNow, addLedger, notify, money, gameSalt, refundPurchaseMoney } from '../store/game';
import type { Case, CaseReason, Purchase, Sale } from '../store/types';
import { CASE_REASON_LABEL } from '../store/types';
import { caseSellerResponse, caseBuyerClaimText } from '../bots/templates';
import { ME } from '../sim/auction';
import { keepPurchase } from '../inventory/inventory';
import { saleProblem } from '../bots/brain';
import { reverseDonation } from '../sell/charity';
import { damagedCondition } from '../shipping/transit';

/*
 * Returns & the BotBay Guarantee.
 *
 * Buyer cases (the player bought something): the bot seller answers in character; the
 * player can escalate and the Guarantee reviews the hidden truth. False claims lose.
 *
 * Seller cases (a bot bought from the player): opened when the player overstated the
 * condition, hid missing parts, or resold a fake. The Guarantee sides with the truth.
 */

const BOTBAY = 'botbay';

/* ───────────────────────── truth review ───────────────────────── */

export interface Review {
  /** something is genuinely wrong with the item vs. the listing */
  problem: string | null;
  /** is THIS claim supported */
  valid: boolean;
  /** scams where nothing worth returning was sent */
  noReturnNeeded: boolean;
}

export function reviewPurchase(p: Purchase, reason: CaseReason): Review {
  const t = p.truth;
  const gap = CONDITION_RANK[p.condition] - CONDITION_RANK[t.condition];
  const undisclosed = t.missing.filter((m) => !p.disclosed.includes(m));
  let problem: string | null = null;
  if (t.scam === 'bricks') problem = 'The box contained bricks instead of the item.';
  else if (t.scam === 'empty') problem = 'The box was empty.';
  else if (t.scam === 'printout') problem = 'The buyer received a printed photo of the item.';
  else if (t.scam === 'knockoff') problem = 'The item is a counterfeit.';
  else if (t.scam === 'wrong_model') problem = 'A different, cheaper model was sent.';
  else if (p.transit === 'damaged' && p.status === 'delivered') problem = 'The item was damaged in transit (the carrier’s scans show the parcel was crushed on the way).';
  else if (t.broken && p.condition !== 'PARTS') problem = 'The item does not work, but was not listed for parts.';
  else if (gap >= 1) problem = `The item is in worse condition than listed (${t.condition.replace(/_/g, ' ').toLowerCase()} vs ${p.condition.replace(/_/g, ' ').toLowerCase()}).`;
  else if (undisclosed.length) problem = `Undisclosed missing part${undisclosed.length > 1 ? 's' : ''}: ${undisclosed.join(', ')}.`;
  let valid: boolean;
  if (reason === 'changed_mind') valid = p.returns === '30d';
  else valid = problem !== null;
  return { problem, valid, noReturnNeeded: t.scam === 'bricks' || t.scam === 'empty' || t.scam === 'printout' };
}

function replyDelay(botId: string, seq: number): number {
  const b = getBot(botId);
  const r = new Rng(hashInts(WORLD_SEED, hashStr(botId), seq, 0xca));
  return Math.max(6000, (b?.replyMins ?? 1) * 0.5 * MIN * r.float(0.6, 1.4));
}

function pushMsg(c: Case, from: string, text: string, t: number) {
  c.messages.push({ from, text, t });
}

/* ───────────────────────── buyer side (player opened) ───────────────────────── */

/** Returns and claims can be opened for 30 days after delivery, like the real thing. */
export const RETURN_WINDOW = 30 * 24 * 60 * MIN;

/** Why a return can't be opened for this purchase, or null if it can. */
export function returnBlocker(p: Purchase, now = simNow()): string | null {
  if (p.status !== 'delivered') return 'not_delivered';
  if (p.caseId) return 'open_case';
  if (p.decision === 'returned' || p.decision === 'refunded') return 'done';
  if (now > p.timeline.delivered + RETURN_WINDOW) return 'window';
  // you can't return something you no longer have: sold it, or it's listed or in a sale
  if (p.invId) {
    const st = useGame.getState();
    const inv = st.inventory.find((i) => i.id === p.invId);
    if (inv?.soldAt) return 'sold';
    if (inv?.listingId && st.listings.some((l) => l.id === inv.listingId && l.status === 'active')) return 'listed';
    if (st.sales.some((x) => x.invId === p.invId && x.status !== 'cancelled' && x.status !== 'returned')) return 'sold';
  }
  return null;
}

export function canOpenCase(p: Purchase): boolean {
  return returnBlocker(p) === null;
}

export function openCase(purchaseId: string, reason: CaseReason, details: string, screenshotId?: string): string | null {
  const now = simNow();
  const p = useGame.getState().purchases.find((x) => x.id === purchaseId);
  if (!p || !canOpenCase(p)) return null;
  let id = '';
  useGame.setState((s) => {
    s.counters.id += 1;
    id = `c${s.counters.id}`;
    const c: Case = {
      id,
      role: 'buyer',
      purchaseId,
      counterpartyId: p.sellerId,
      reason,
      details: details.trim(),
      screenshotId,
      status: 'open',
      messages: [],
      createdAt: now,
      nextAt: now + replyDelay(p.sellerId, 1),
      refundAmount: round2(p.price + p.shipping),
      stage: 0,
    };
    pushMsg(c, ME, `${CASE_REASON_LABEL[reason]}.${details.trim() ? ' ' + details.trim() : ''}`, now);
    s.cases.unshift(c);
    const x = s.purchases.find((y) => y.id === purchaseId)!;
    x.caseId = id;
    x.decision = 'return_open';
  });
  notify('case', 'Return request opened', `${p.title} — the seller has been notified.`, `/case/${id}`, { toast: false });
  return id;
}

export function escalateCase(caseId: string): void {
  const now = simNow();
  useGame.setState((s) => {
    const c = s.cases.find((x) => x.id === caseId);
    if (!c || (c.status !== 'seller_responded' && c.status !== 'open')) return;
    c.status = 'escalated';
    c.nextAt = now + 0.8 * MIN + Math.random() * 0.8 * MIN;
    pushMsg(c, BOTBAY, 'We’ve received your request to step in. A BotBay Guarantee specialist is reviewing the listing, photos, messages and tracking. You’ll hear back shortly.', now);
  });
}

export function acceptPartialRefund(caseId: string): void {
  const now = simNow();
  const c = useGame.getState().cases.find((x) => x.id === caseId);
  if (!c || c.status !== 'seller_responded' || c.sellerStance !== 'partial') return;
  const p = useGame.getState().purchases.find((x) => x.id === c.purchaseId)!;
  useGame.setState((s) => {
    const x = s.cases.find((y) => y.id === caseId)!;
    x.status = 'closed_buyer_kept';
    pushMsg(x, ME, `I accept the partial refund of ${money(x.refundAmount)}.`, now);
    const pp = s.purchases.find((y) => y.id === c.purchaseId)!;
    pp.decision = 'kept';
  });
  refundPurchaseMoney(p.id, c.refundAmount, `Partial refund · ${p.title}`, caseId);
  keepPurchase(p.id, true);
}

export function shipReturn(caseId: string): void {
  const now = simNow();
  useGame.setState((s) => {
    const c = s.cases.find((x) => x.id === caseId);
    if (!c || c.status !== 'awaiting_return' || c.role !== 'buyer') return;
    const r = new Rng(hashInts(WORLD_SEED, hashStr(caseId), gameSalt(), 0x7e7));
    c.status = 'return_shipped';
    c.returnLabel = { shippedAt: now, deliverAt: now + r.float(2, 6) * MIN };
    pushMsg(c, ME, 'I’ve shipped the return with the prepaid label.', now);
  });
}

export function closeCaseByBuyer(caseId: string): void {
  const now = simNow();
  useGame.setState((s) => {
    const c = s.cases.find((x) => x.id === caseId);
    if (!c || c.role !== 'buyer' || c.status.startsWith('closed')) return;
    c.status = 'closed_buyer_kept';
    c.refundAmount = 0;
    pushMsg(c, ME, 'I’ve closed this request.', now);
    const p = s.purchases.find((y) => y.id === c.purchaseId);
    if (p) {
      p.decision = 'none';
      p.caseId = undefined;
    }
  });
}

function decideStance(c: Case, p: Purchase, rv: Review): 'accept' | 'partial' | 'refuse' {
  const b = getBot(p.sellerId)!;
  const r = new Rng(hashInts(WORLD_SEED, hashStr(c.id), gameSalt(), 0x57a));
  const per = b.personality;
  if (per === 'scammer') return 'refuse';
  if (c.reason === 'changed_mind') return p.returns === '30d' ? 'accept' : 'refuse';
  if (rv.valid) {
    if (per === 'honest' || per === 'premium') return r.chance(0.8) ? 'accept' : 'partial';
    if (per === 'sketchy') return r.chance(0.5) ? 'partial' : 'refuse';
    return r.chance(0.6) ? 'accept' : 'partial';
  }
  if (per === 'honest' || per === 'premium') return r.chance(0.15) ? 'partial' : 'refuse';
  return 'refuse';
}

function processBuyerCase(c: Case, now: number): void {
  const p = useGame.getState().purchases.find((x) => x.id === c.purchaseId);
  if (!p) return;
  const b = getBot(p.sellerId)!;
  if (c.status === 'open' && now >= c.nextAt) {
    const rv = reviewPurchase(p, c.reason);
    const stance = decideStance(c, p, rv);
    const partial = round2((p.price + p.shipping) * (rv.problem ? 0.35 : 0.15));
    const text = caseSellerResponse(b, stance, hashStr(c.id), partial);
    useGame.setState((s) => {
      const x = s.cases.find((y) => y.id === c.id)!;
      x.sellerStance = stance;
      pushMsg(x, b.id, text, now);
      if (stance === 'accept') {
        x.status = rv.noReturnNeeded ? 'closed_refunded' : 'awaiting_return';
        if (c.reason === 'changed_mind') {
          const ret = round2(Math.min(12, 5 + getItem(p.itemId).weight * 0.8));
          x.refundAmount = round2(p.price + p.shipping - ret);
          pushMsg(x, BOTBAY, `Return approved. Because this is a change-of-mind return, return shipping (${money(ret)}) is deducted from your refund.`, now);
        }
      } else {
        x.status = 'seller_responded';
        if (stance === 'partial') x.refundAmount = partial;
      }
      x.nextAt = now + 6 * MIN;
    });
    if (stance === 'accept' && rv.noReturnNeeded) refundPurchase(c.id, p, false);
    notify('case', `${b.handle} responded to your return request`, text.length > 90 ? text.slice(0, 88) + '…' : text, `/case/${c.id}`);
    return;
  }
  if (c.status === 'seller_responded' && now >= c.nextAt && c.sellerStance === 'refuse') {
    // seller stopped responding → offer to escalate (auto-escalate after a while)
    escalateCase(c.id);
    return;
  }
  if (c.status === 'escalated' && now >= c.nextAt) {
    const rv = reviewPurchase(p, c.reason);
    const anyProblem = rv.problem !== null && c.reason !== 'changed_mind';
    const win = rv.valid || anyProblem;
    useGame.setState((s) => {
      const x = s.cases.find((y) => y.id === c.id)!;
      x.decision = { valid: win, note: win ? (rv.problem ?? 'The seller’s return policy allows this return.') : 'Our review found the item matches the listing description and photos.', at: now };
      if (win) {
        s.stats.casesWon += 1;
        x.refundAmount = round2(p.price + p.shipping);
        if (rv.noReturnNeeded) {
          x.status = 'closed_refunded';
          pushMsg(
            x,
            BOTBAY,
            `Decision: in your favor. ${rv.problem} You don’t need to return anything. A full refund of ${money(x.refundAmount)} has been issued. The seller’s account has been flagged.`,
            now,
          );
        } else {
          x.status = 'awaiting_return';
          pushMsg(
            x,
            BOTBAY,
            `Decision: in your favor. ${rv.problem ?? ''} Please ship the item back with the prepaid label; you’ll get a full refund of ${money(x.refundAmount)} when it’s delivered.`,
            now,
          );
        }
      } else {
        s.stats.casesLost += 1;
        if (!rv.problem) s.stats.falseReports += 1;
        x.status = 'closed_denied';
        pushMsg(
          x,
          BOTBAY,
          'Decision: in the seller’s favor. Our review found the item matches the listing (condition, contents and authenticity). No refund was issued. Repeated unfounded claims can limit your account.',
          now,
        );
        const pp = s.purchases.find((y) => y.id === c.purchaseId)!;
        pp.decision = pp.invId ? 'kept' : 'none';
      }
    });
    if (win && rv.noReturnNeeded) refundPurchase(c.id, p, true);
    notify('case', win ? '✅ BotBay Guarantee: decided in your favor' : 'BotBay Guarantee: decided in the seller’s favor', p.title, `/case/${c.id}`);
    return;
  }
  if (c.status === 'return_shipped' && c.returnLabel?.deliverAt && now >= c.returnLabel.deliverAt) {
    refundPurchase(c.id, p, false);
    useGame.setState((s) => {
      const x = s.cases.find((y) => y.id === c.id)!;
      x.status = 'closed_refunded';
      x.returnLabel = { ...x.returnLabel, delivered: true };
      pushMsg(x, BOTBAY, `Return delivered to the seller. Refund of ${money(x.refundAmount)} issued to your BotBay balance.`, now);
    });
  }
}

function refundPurchase(caseId: string, p: Purchase, flagged: boolean): void {
  const c = useGame.getState().cases.find((x) => x.id === caseId)!;
  refundPurchaseMoney(p.id, c.refundAmount, `Refund · ${p.title}${flagged ? ' (BotBay Guarantee)' : ''}`, caseId);
  useGame.setState((s) => {
    const pp = s.purchases.find((y) => y.id === p.id)!;
    pp.decision = 'returned';
    if (pp.invId) {
      const i = s.inventory.find((y) => y.id === pp.invId);
      if (i) {
        s.inventory = s.inventory.filter((y) => y.id !== pp.invId);
        // any active listing of that item is pulled
        const L = s.listings.find((l) => l.id === i.listingId && l.status === 'active');
        if (L) L.status = 'ended';
      }
      pp.invId = undefined;
    }
  });
  notify('case', `Refund issued: ${money(c.refundAmount)}`, p.title, `/case/${caseId}`, { toast: true });
}

/* ───────────────────────── seller side (a bot opened against the player) ───────────────────────── */

export function openSellerCase(saleId: string, reason: CaseReason, now: number, quiet = false): string {
  const sale = useGame.getState().sales.find((x) => x.id === saleId)!;
  const b = getBot(sale.buyerId)!;
  let id = '';
  useGame.setState((s) => {
    s.counters.id += 1;
    id = `c${s.counters.id}`;
    const c: Case = {
      id,
      role: 'seller',
      saleId,
      counterpartyId: sale.buyerId,
      reason,
      details: '',
      status: 'open',
      messages: [],
      createdAt: now,
      nextAt: now + 8 * MIN,
      refundAmount: round2(sale.price + sale.shipping),
      stage: 0,
    };
    pushMsg(c, b.id, caseBuyerClaimText(reason, hashStr(saleId)), now);
    s.cases.unshift(c);
    const x = s.sales.find((y) => y.id === saleId)!;
    x.status = 'claim';
    x.caseId = id;
    s.stats.claimsAgainstMe += 1;
  });
  if (!quiet) notify('case', `⚠️ ${b.handle} opened a return request`, `${CASE_REASON_LABEL[reason]} — ${sale.title}. Respond within 8 minutes.`, `/case/${id}`);
  return id;
}

function saleOf(c: Case): Sale | undefined {
  return useGame.getState().sales.find((x) => x.id === c.saleId);
}

export function sellerAcceptReturn(caseId: string): void {
  const now = simNow();
  useGame.setState((s) => {
    const c = s.cases.find((x) => x.id === caseId);
    if (!c || c.role !== 'seller' || (c.status !== 'open' && c.status !== 'seller_responded')) return;
    c.status = 'awaiting_return';
    c.nextAt = now + (0.4 + Math.random()) * MIN;
    pushMsg(c, ME, 'Sorry about that — please send it back and I’ll refund you in full.', now);
  });
}

export function sellerOfferPartial(caseId: string, amount: number): { ok: boolean; error?: string } {
  const c = useGame.getState().cases.find((x) => x.id === caseId);
  if (!c || c.role !== 'seller' || c.status !== 'open') return { ok: false, error: 'You can’t offer a partial refund right now.' };
  const sale = saleOf(c)!;
  amount = round2(amount);
  if (!(amount > 0 && amount < sale.price + sale.shipping)) return { ok: false, error: 'Enter an amount less than the order total.' };
  const now = simNow();
  useGame.setState((s) => {
    const x = s.cases.find((y) => y.id === caseId)!;
    x.status = 'seller_responded';
    x.sellerStance = 'partial';
    x.refundAmount = amount;
    x.nextAt = now + replyDelay(c.counterpartyId, 2);
    pushMsg(x, ME, `Would you accept a partial refund of ${money(amount)} and keep the item?`, now);
  });
  return { ok: true };
}

export function sellerEscalate(caseId: string): void {
  const now = simNow();
  useGame.setState((s) => {
    const c = s.cases.find((x) => x.id === caseId);
    if (!c || c.role !== 'seller' || c.status.startsWith('closed') || c.status === 'escalated') return;
    c.status = 'escalated';
    c.nextAt = now + (0.8 + Math.random() * 0.8) * MIN;
    pushMsg(c, ME, 'I described the item accurately. I’m asking BotBay to review.', now);
    pushMsg(c, BOTBAY, 'A BotBay Guarantee specialist is reviewing the listing, your photos and the buyer’s claim.', now);
  });
}

function sellerTruth(sale: Sale) {
  return Promise.resolve(saleProblem(sale));
}

function processSellerCase(c: Case, now: number): void {
  const sale = saleOf(c);
  if (!sale) return;
  const b = getBot(c.counterpartyId)!;
  if (c.status === 'open' && now >= c.nextAt) {
    sellerEscalate(c.id);
    useGame.setState((s) => {
      pushMsg(s.cases.find((x) => x.id === c.id)!, BOTBAY, 'The seller didn’t respond in time, so we stepped in automatically.', now);
    });
    return;
  }
  if (c.status === 'seller_responded' && c.sellerStance === 'partial' && now >= c.nextAt) {
    void sellerTruth(sale).then((prob) => {
      const total = sale.price + sale.shipping;
      const need = prob.kind === 'scam' ? 0.85 : prob.kind === 'broken' ? 0.55 : prob.kind === 'condition' ? (prob.gap >= 2 ? 0.45 : 0.2) : prob.kind === 'missing' ? 0.2 : 0.08;
      const cur = useGame.getState().cases.find((x) => x.id === c.id)!;
      if (cur.status !== 'seller_responded') return;
      if (cur.refundAmount >= total * need) {
        useGame.setState((s) => {
          const x = s.cases.find((y) => y.id === c.id)!;
          x.status = 'closed_buyer_kept';
          pushMsg(x, b.id, 'OK, I’ll accept that partial refund.', now);
          const sl = s.sales.find((y) => y.id === sale.id)!;
          sl.status = 'completed';
        });
        addLedger('refund_out', -cur.refundAmount, `Partial refund to ${b.handle} · ${sale.title}`, c.id);
        creditFeeForRefund(sale, cur.refundAmount, c.id);
        notify('case', `${b.handle} accepted your partial refund`, sale.title, `/case/${c.id}`);
      } else {
        useGame.setState((s) => {
          const x = s.cases.find((y) => y.id === c.id)!;
          x.status = 'escalated';
          x.nextAt = now + MIN;
          pushMsg(x, b.id, 'That’s not enough. I’m asking BotBay to step in.', now);
        });
        notify('case', `${b.handle} declined and escalated`, sale.title, `/case/${c.id}`);
      }
    });
    useGame.setState((s) => {
      s.cases.find((x) => x.id === c.id)!.nextAt = now + 10 * MIN;
    });
    return;
  }
  if (c.status === 'escalated' && now >= c.nextAt) {
    useGame.setState((s) => {
      s.cases.find((x) => x.id === c.id)!.nextAt = now + 10 * MIN;
    });
    void sellerTruth(sale).then((prob) => {
      const buyerWins = prob.kind !== null;
      const L = useGame.getState().listings.find((l) => l.id === sale.listingId);
      const noReturn = L?.truth.scam === 'bricks' || L?.truth.scam === 'empty' || L?.truth.scam === 'printout';
      useGame.setState((s) => {
        const x = s.cases.find((y) => y.id === c.id)!;
        x.decision = {
          valid: buyerWins,
          note: buyerWins ? 'The item did not match your listing.' : 'Your listing accurately described the item.',
          at: now,
        };
        if (buyerWins) {
          s.stats.casesLost += 1;
          x.refundAmount = round2(sale.price + sale.shipping);
          if (noReturn) {
            x.status = 'closed_refunded';
            pushMsg(
              x,
              BOTBAY,
              `Decision: in the buyer’s favor. What you shipped did not match the listing at all. A full refund of ${money(x.refundAmount)} was taken from your balance. This counts as a seller defect.`,
              now,
            );
          } else {
            x.status = 'awaiting_return';
            x.nextAt = now + (0.4 + Math.random()) * MIN;
            pushMsg(
              x,
              BOTBAY,
              `Decision: in the buyer’s favor — ${prob.kind === 'condition' ? 'the item’s condition was overstated' : prob.kind === 'missing' ? 'parts were missing but not disclosed' : prob.kind === 'broken' ? 'the item doesn’t work but wasn’t listed for parts' : 'the item wasn’t as described'}. The buyer will return it and you’ll refund ${money(x.refundAmount)} when it arrives. Tip: describe condition honestly to avoid claims.`,
              now,
            );
          }
        } else {
          s.stats.casesWon += 1;
          x.status = 'closed_denied';
          pushMsg(x, BOTBAY, 'Decision: in your favor. The item matches your listing. The buyer’s request was closed and you keep the payment.', now);
          const sl = s.sales.find((y) => y.id === sale.id)!;
          sl.status = 'completed';
        }
      });
      if (buyerWins && noReturn) {
        addLedger('refund_out', -round2(sale.price + sale.shipping), `Guarantee refund · ${sale.title}`, c.id);
        creditFeeForRefund(sale, round2(sale.price + sale.shipping), c.id);
        useGame.setState((s) => {
          s.sales.find((y) => y.id === sale.id)!.status = 'returned';
          // a buyer's earlier positive feedback is replaced, never doubled
          s.feedback = s.feedback.filter((f) => f.id !== `fb${sale.id}`);
          if (!s.feedback.some((f) => f.id === `fbneg${sale.id}`))
            s.feedback.unshift({
              id: `fbneg${sale.id}`,
              saleId: sale.id,
              t: now,
              from: b.id,
              to: ME,
              role: 'seller',
              rating: 'negative',
              comment: 'Item was nothing like the listing. Avoid.',
              title: sale.title,
              price: sale.price,
            });
        });
      }
      notify('case', buyerWins ? 'BotBay Guarantee: decided in the buyer’s favor' : '✅ BotBay Guarantee: decided in your favor', sale.title, `/case/${c.id}`);
    });
    return;
  }
  if (c.status === 'awaiting_return' && now >= c.nextAt && !c.returnLabel) {
    const r = new Rng(hashInts(WORLD_SEED, hashStr(c.id), gameSalt(), 0x7e8));
    useGame.setState((s) => {
      const x = s.cases.find((y) => y.id === c.id)!;
      x.status = 'return_shipped';
      x.returnLabel = { shippedAt: now, deliverAt: now + r.float(2, 5) * MIN };
      pushMsg(x, b.id, 'Return shipped.', now);
    });
    notify('case', 'Return on its way back to you', sale.title, `/case/${c.id}`, { toast: false });
    return;
  }
  if (c.status === 'return_shipped' && c.returnLabel?.deliverAt && now >= c.returnLabel.deliverAt) {
    addLedger('refund_out', -c.refundAmount, `Refund for return · ${sale.title}`, c.id);
    creditFeeForRefund(sale, c.refundAmount, c.id);
    useGame.setState((s) => {
      const x = s.cases.find((y) => y.id === c.id)!;
      x.status = 'closed_refunded';
      x.returnLabel = { ...x.returnLabel, delivered: true };
      pushMsg(x, BOTBAY, `The return was delivered to you and ${money(x.refundAmount)} was refunded to the buyer. The item is back in your inventory.`, now);
      const sl = s.sales.find((y) => y.id === sale.id)!;
      sl.status = 'returned';
      if (sale.invId) {
        const i = s.inventory.find((y) => y.id === sale.invId);
        if (i) {
          i.soldAt = undefined;
          i.listingId = undefined;
          // it comes back in the state the carrier left it in
          if (sale.transit === 'damaged') i.condition = damagedCondition(i.condition, getItem(i.itemId).fragility);
        }
      }
    });
    notify('case', 'Return received — item back in inventory', sale.title, '/my/inventory');
  }
}

/**
 * A refunded sale gets its final value fee back in proportion to the refund (full refund → full
 * fee), and a charity sale takes back the same share of its donation.
 */
export function creditFeeForRefund(sale: Sale, refunded: number, ref: string): void {
  const frac = Math.min(1, refunded / Math.max(0.01, sale.price + sale.shipping));
  const credit = round2(sale.fvf * frac);
  if (credit > 0) addLedger('fee_fvf', credit, `Final value fee credit for refunded order · ${sale.title}`, ref);
  reverseDonation(sale, frac, ref);
}

/**
 * One of the player's parcels arrived damaged and wasn't insured: the buyer asks for a return,
 * and since the carrier's scans show the damage, BotBay approves it straight away. The buyer
 * sends it back and gets a full refund; the item comes back to the player in its damaged state.
 */
export function openTransitDamageCase(saleId: string, now: number): string {
  const id = openSellerCase(saleId, 'damaged', now, true);
  const sale = useGame.getState().sales.find((x) => x.id === saleId)!;
  useGame.setState((s) => {
    // the carrier's fault, not the seller's
    s.stats.claimsAgainstMe = Math.max(0, s.stats.claimsAgainstMe - 1);
    const c = s.cases.find((x) => x.id === id)!;
    c.status = 'awaiting_return';
    c.nextAt = now + (0.4 + Math.random()) * MIN;
    c.refundAmount = round2(sale.price + sale.shipping);
    c.decision = { valid: true, note: 'The carrier’s scans show the parcel was damaged in transit.', at: now };
    pushMsg(
      c,
      BOTBAY,
      `The carrier’s scans show this parcel was damaged in transit. It wasn’t insured, so the buyer will send the item back and get a full refund of ${money(c.refundAmount)} when it arrives. This doesn’t count against your seller level. Tip: add shipping insurance at the label for valuable or fragile items.`,
      now,
    );
  });
  notify('case', '📦 Your parcel arrived damaged', `${sale.title} was damaged in transit and wasn’t insured. The buyer is sending it back for a full refund.`, `/case/${id}`);
  return id;
}

/* ───────────────────────── tick ───────────────────────── */

export function processCases(now: number): void {
  for (const c of useGame.getState().cases) {
    if (c.status.startsWith('closed')) continue;
    if (c.role === 'buyer') processBuyerCase(c, now);
    else processSellerCase(c, now);
  }
}
