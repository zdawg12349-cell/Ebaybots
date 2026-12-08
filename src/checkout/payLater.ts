import { MIN, round2 } from '../pricing/market';
import { useGame, simNow, addLedger, notify, money } from '../store/game';
import type { GameState, Installment, PayPlan } from '../store/types';

/*
 * "Pay in 4", like the buy-now-pay-later options at real checkouts: pay a quarter of the order
 * now and the rest in three equal payments, one an hour (game time). No interest if you pay on
 * time. It isn't free money:
 *  - you still pay the whole amount, taken from your balance automatically when each payment is
 *    due (or sooner if you choose);
 *  - your spending limit starts small and grows with your sales and on-time payments, and
 *    shrinks after late ones;
 *  - a payment that can't be taken on its due date is late: a late fee is added (at most $5, and
 *    never more than a quarter of the payment), the money is taken as soon as you have it (sale
 *    money pays it first), and you can't buy anything until it's paid;
 *  - if you return an item, the refund first cancels what you still owe on it.
 * The clock stops while you're away, like everything else of yours.
 */

export const PAY4_MIN = 20;
export const PAY4_CAP = 1500;
export const PAY4_EVERY = 60 * MIN;
export const LATE_FEE = 5;

const plans = (st: GameState = useGame.getState()) => st.payPlans ?? [];
const owedOn = (i: Installment) => round2(Math.max(0, i.amount - i.paid) + Math.max(0, (i.fee ?? 0) - (i.feePaid ?? 0)));

/** What's still to pay on all plans (late fees included). */
export function payLaterOwed(st: GameState = useGame.getState()): number {
  return round2(plans(st).reduce((a, p) => a + p.installments.reduce((b, i) => b + owedOn(i), 0), 0));
}

/** What's past due right now. */
export function payLaterOverdue(now = simNow(), st: GameState = useGame.getState()): number {
  return round2(plans(st).reduce((a, p) => a + p.installments.filter((i) => i.due <= now).reduce((b, i) => b + owedOn(i), 0), 0));
}

/** The spending limit: grows with sales and on-time payments, shrinks after late ones. */
export function payLaterLimit(st: GameState = useGame.getState()): number {
  const sold = st.sales.filter((x) => x.status !== 'cancelled' && x.status !== 'returned').reduce((a, x) => a + x.price, 0);
  const all = plans(st).flatMap((p) => p.installments);
  const onTime = all.filter((i) => i.paid >= i.amount - 0.005 && i.amount > 0 && !i.late && i.paidAt !== undefined).length;
  const late = all.filter((i) => i.late).length;
  const lim = Math.min(PAY4_CAP, 75 + 0.15 * sold + 5 * onTime) * Math.max(0.25, 1 - 0.25 * late);
  return Math.floor(lim);
}

export function payLaterAvailable(st: GameState = useGame.getState()): number {
  return Math.max(0, round2(payLaterLimit(st) - payLaterOwed(st)));
}

/** The four payments for an amount: the first today, then one every hour. */
export function payLaterSchedule(amount: number, now = simNow()): { today: number; later: { due: number; amount: number }[] } {
  const part = Math.floor((amount / 4) * 100) / 100;
  const today = round2(amount - part * 3);
  return { today, later: [1, 2, 3].map((k) => ({ due: now + k * PAY4_EVERY, amount: part })) };
}

/** Why this order can't use Pay in 4 (null if it can). `amount` excludes any donation. */
export function payLaterBlocker(amount: number, now = simNow()): string | null {
  if (payLaterOverdue(now) > 0) return `You have an overdue Pay in 4 payment of ${money(payLaterOverdue(now))}.`;
  if (amount < PAY4_MIN) return `Pay in 4 is for orders of ${money(PAY4_MIN)} or more.`;
  const avail = payLaterAvailable();
  if (amount > avail + 1e-6) return `This is over your Pay in 4 limit: ${money(avail)} available of ${money(payLaterLimit())}. Your limit grows as you sell and pay on time.`;
  return null;
}

/** Start a plan for an order whose full price was just charged: the three later payments come back now. */
export function startPlan(orderId: string, orderNumber: string, amount: number, now = simNow()): PayPlan {
  const sch = payLaterSchedule(amount, now);
  const plan: PayPlan = {
    id: `pp${orderId}`,
    orderId,
    orderNumber,
    total: round2(amount),
    createdAt: now,
    installments: [{ due: now, amount: sch.today, paid: sch.today, paidAt: now }, ...sch.later.map((l) => ({ due: l.due, amount: l.amount, paid: 0 }))],
    status: 'active',
  };
  useGame.setState((s) => {
    s.payPlans = [plan, ...(s.payPlans ?? [])].slice(0, 100);
    const o = s.orders.find((x) => x.id === orderId);
    if (o) o.payPlan = plan.id;
  });
  addLedger('paylater', round2(amount - sch.today), `Pay in 4 for order ${orderNumber}: ${money(amount - sch.today)} in 3 payments later`, orderId);
  return plan;
}

function statusOf(p: PayPlan, now: number): PayPlan['status'] {
  if (p.installments.every((i) => owedOn(i) <= 0.005)) return 'paid';
  return p.installments.some((i) => i.due <= now && owedOn(i) > 0.005) ? 'overdue' : 'active';
}

/** Take up to `max` from the balance for this payment (the payment first, then its late fee). */
function collect(planId: string, k: number, max: number, now: number): number {
  const p = plans().find((x) => x.id === planId)!;
  const i = p.installments[k];
  const pay = round2(Math.min(max, Math.max(0, i.amount - i.paid)));
  const fee = round2(Math.min(max - pay, Math.max(0, (i.fee ?? 0) - (i.feePaid ?? 0))));
  if (pay <= 0 && fee <= 0) return 0;
  useGame.setState((s) => {
    const x = s.payPlans!.find((y) => y.id === planId)!.installments[k];
    x.paid = round2(x.paid + pay);
    if (fee > 0) x.feePaid = round2((x.feePaid ?? 0) + fee);
    if (x.paid >= x.amount - 0.005) x.paidAt = x.paidAt ?? now;
  });
  if (pay > 0) addLedger('paylater', -pay, `Pay in 4 payment ${k + 1} of 4 · order ${p.orderNumber}${i.late ? ' (late)' : ''}`, p.orderId);
  if (fee > 0) addLedger('late_fee', -fee, `Late fee · Pay in 4 payment ${k + 1} of 4 · order ${p.orderNumber}`, p.orderId);
  return round2(pay + fee);
}

function refreshStatus(now: number): void {
  useGame.setState((s) => {
    for (const p of s.payPlans ?? []) p.status = statusOf(p, now);
  });
}

/** Payments that are due are taken from the balance; ones that can't be are late. */
export function processPlans(now = simNow()): void {
  for (const p of plans()) {
    if (p.status === 'paid') continue;
    p.installments.forEach((i, k) => {
      if (i.due > now || owedOn(i) <= 0.005) return;
      const wallet = useGame.getState().wallet;
      if (wallet > 0.005) collect(p.id, k, Math.min(wallet, owedOn(i)), now);
      const after = plans().find((x) => x.id === p.id)!.installments[k];
      if (after.amount - after.paid > 0.005 && !after.late) {
        // a missed payment: a late fee (capped), and buying is on hold until it's paid
        const fresh = plans().find((x) => x.id === p.id)!;
        const capLeft = round2(fresh.total * 0.25 - fresh.installments.reduce((a, x) => a + (x.fee ?? 0), 0));
        const fee = round2(Math.max(0, Math.min(LATE_FEE, after.amount * 0.25, capLeft)));
        useGame.setState((s) => {
          const x = s.payPlans!.find((y) => y.id === p.id)!.installments[k];
          x.late = true;
          x.fee = fee;
        });
        notify(
          'system',
          `⚠️ Pay in 4 payment missed: ${money(after.amount - after.paid)}`,
          `Order ${p.orderNumber}. A ${money(fee)} late fee was added. It’s taken from your balance as soon as you have the money (sales pay it first), and you can’t buy anything until it’s paid.`,
          '/my/wallet',
        );
      }
    });
  }
  refreshStatus(now);
}

/** Pay the next payment on a plan early. */
export function payNext(planId: string): { ok: boolean; error?: string } {
  const now = simNow();
  const p = plans().find((x) => x.id === planId);
  const k = p ? p.installments.findIndex((i) => owedOn(i) > 0.005) : -1;
  if (!p || k < 0) return { ok: false, error: 'Nothing left to pay on this plan.' };
  const need = owedOn(p.installments[k]);
  if (useGame.getState().wallet + 1e-6 < need) return { ok: false, error: `You need ${money(need)}.` };
  collect(p.id, k, need, now);
  refreshStatus(now);
  return { ok: true };
}

/** Pay everything left on a plan. */
export function payOff(planId: string): { ok: boolean; error?: string } {
  const now = simNow();
  const p = plans().find((x) => x.id === planId);
  if (!p) return { ok: false, error: 'Plan not found.' };
  const need = round2(p.installments.reduce((a, i) => a + owedOn(i), 0));
  if (need <= 0) return { ok: false, error: 'Nothing left to pay on this plan.' };
  if (useGame.getState().wallet + 1e-6 < need) return { ok: false, error: `You need ${money(need)}.` };
  p.installments.forEach((i, k) => collect(p.id, k, owedOn(i), now));
  refreshStatus(now);
  return { ok: true };
}

/** While the player was away, nothing of theirs moved: push the unpaid due dates back. */
export function shiftPlans(gap: number): void {
  if (gap <= 0 || !plans().length) return;
  useGame.setState((s) => {
    for (const p of s.payPlans ?? []) for (const i of p.installments) if (i.amount - i.paid > 0.005 && !i.late) i.due += gap;
  });
}
