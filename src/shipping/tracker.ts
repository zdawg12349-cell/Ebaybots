import { useGame, notify, money, refundPurchaseMoney } from '../store/game';
import type { Purchase, ShipStatus } from '../store/types';
import { statusAt, STATUS_LABEL } from './shipping';
import { scheduleSellerFeedback, sellerLeavesBuyerFeedback } from '../inventory/inventory';

/** The exact delivery notification required by the spec. */
export const DELIVERED_TEXT = '📦 Your package has arrived! Unbox it now.';

const AUTH_FAIL = new Set(['knockoff', 'printout', 'bricks', 'empty', 'wrong_model']);

/** Advance every in-flight purchase. `quiet` collapses notifications after a long absence. */
export function processPurchases(now: number, quiet = false): void {
  const st = useGame.getState();
  for (const p of st.purchases) {
    if (p.status === 'delivered' && p.sellerFeedbackAt && !p.feedbackFromSeller && now >= p.sellerFeedbackAt) sellerLeavesBuyerFeedback(p.id);
    if (p.status === 'delivered' || p.status === 'auth_failed' || p.status === 'cancelled') continue;
    let next: ShipStatus = statusAt(p.timeline, now);
    // authentication center: counterfeits & scams never leave it
    if (p.auth && p.timeline.auth && now >= p.timeline.auth && p.truth.scam && AUTH_FAIL.has(p.truth.scam)) next = 'auth_failed';
    if (next === p.status) continue;
    const passedAuth = p.auth && p.timeline.auth !== undefined && now >= p.timeline.auth && next !== 'auth_failed';
    useGame.setState((s) => {
      const x = s.purchases.find((y) => y.id === p.id)!;
      x.status = next;
      if (passedAuth) x.passedAuth = true;
      x.notified.push(next);
    });
    if (next === 'auth_failed') {
      const amt = Math.round((p.price + p.shipping) * 100) / 100;
      refundPurchaseMoney(p.id, amt, `Authenticity Guarantee refund · ${p.title}`, p.id);
      useGame.setState((s) => {
        const x = s.purchases.find((y) => y.id === p.id)!;
        x.decision = 'refunded';
      });
      notify(
        'shipping',
        '🛑 Failed authentication — you’ve been refunded',
        `Our authenticators found ${p.title} isn’t genuine. ${money(amt)} is back in your balance and the item won’t be shipped to you.`,
        `/order/${p.id}`,
      );
      continue;
    }
    if (next === 'delivered') {
      notify('delivered', DELIVERED_TEXT, p.title, `/unbox/${p.id}`);
      scheduleSellerFeedback(useGame.getState().purchases.find((y) => y.id === p.id) as Purchase, now);
      continue;
    }
    if (quiet) continue;
    if (passedAuth && p.status === 'auth_center') {
      notify('shipping', '✅ Passed authentication', `${p.title} was verified by our authenticators and is on its way.`, `/order/${p.id}`);
      continue;
    }
    const body: Record<string, string> = {
      shipped: `${p.carrier} picked up your package. Tracking ${p.tracking}.`,
      in_transit: 'Your package is moving through the BotPost network.',
      auth_center: 'Arrived at the authentication center for inspection.',
      out_for_delivery: 'Your package is out for delivery today!',
    };
    notify('shipping', `${STATUS_LABEL[next]}: ${p.title.length > 48 ? p.title.slice(0, 46) + '…' : p.title}`, body[next] ?? '', `/order/${p.id}`, { toast: next !== 'in_transit' });
  }
}
