import { getItem } from '../catalog';
import { MIN } from '../pricing/market';
import { useGame, notify, money, refundPurchaseMoney, simNow } from '../store/game';
import type { Purchase, ShipStatus } from '../store/types';
import { statusAt, STATUS_LABEL } from './shipping';
import { damagedCondition } from './transit';
import { scheduleSellerFeedback, sellerLeavesBuyerFeedback } from '../inventory/inventory';

/** The exact delivery notification required by the spec. */
export const DELIVERED_TEXT = '📦 Your package has arrived! Unbox it now.';

const AUTH_FAIL = new Set(['knockoff', 'printout', 'bricks', 'empty', 'wrong_model']);

/** A lost parcel is declared lost this long after it should have arrived. */
export const LOST_AFTER = 1.5 * MIN;

/** Advance every in-flight purchase. `quiet` collapses notifications after a long absence. */
export function processPurchases(now: number, quiet = false): void {
  const st = useGame.getState();
  for (const p of st.purchases) {
    if (p.status === 'delivered' && p.sellerFeedbackAt && !p.feedbackFromSeller && now >= p.sellerFeedbackAt) sellerLeavesBuyerFeedback(p.id);
    if (p.status === 'delivered' || p.status === 'auth_failed' || p.status === 'cancelled' || p.status === 'lost') continue;
    if (p.pickup) {
      processPickup(p, now, quiet);
      continue;
    }
    let next: ShipStatus = statusAt(p.timeline, now);
    // a parcel that's being lost stops updating in transit, then the carrier declares it lost
    if (p.transit === 'lost' && (next === 'out_for_delivery' || next === 'delivered')) next = now >= p.timeline.delivered + LOST_AFTER ? 'lost' : 'in_transit';
    // authentication center: counterfeits & scams never leave it
    if (p.auth && p.timeline.auth && now >= p.timeline.auth && p.truth.scam && AUTH_FAIL.has(p.truth.scam)) next = 'auth_failed';
    if (next === p.status) continue;
    const passedAuth = p.auth && p.timeline.auth !== undefined && now >= p.timeline.auth && next !== 'auth_failed';
    useGame.setState((s) => {
      const x = s.purchases.find((y) => y.id === p.id)!;
      x.status = next;
      if (passedAuth) x.passedAuth = true;
      x.notified.push(next);
      // knocked about on the way: the item arrives in worse shape than it left
      if (next === 'delivered' && x.transit === 'damaged') x.truth.condition = damagedCondition(x.truth.condition, getItem(x.itemId).fragility);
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
    if (next === 'lost') {
      const amt = Math.round((p.price + p.shipping) * 100) / 100;
      refundPurchaseMoney(p.id, amt, `Money Back Guarantee: package lost in transit · ${p.title}`, p.id);
      useGame.setState((s) => {
        const x = s.purchases.find((y) => y.id === p.id)!;
        x.decision = 'refunded';
      });
      notify('shipping', '📭 Package lost in transit — you’ve been refunded', `${p.carrier} lost ${p.title}. ${money(amt)} is back in your balance (Money Back Guarantee).`, `/order/${p.id}`);
      continue;
    }
    if (next === 'delivered') {
      notify('delivered', DELIVERED_TEXT, p.transit === 'damaged' ? `${p.title} (the box looks dented)` : p.title, `/unbox/${p.id}`);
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

/** Local pickup: ready → the player collects it in time, or the seller cancels and refunds. */
function processPickup(p: Purchase, now: number, quiet: boolean): void {
  const pk = p.pickup!;
  if (pk.pickedUpAt !== undefined) return;
  if (now >= pk.by) {
    const amt = Math.round((p.price + p.shipping) * 100) / 100;
    refundPurchaseMoney(p.id, amt, `Pickup not collected — order cancelled · ${p.title}`, p.id);
    useGame.setState((s) => {
      const x = s.purchases.find((y) => y.id === p.id)!;
      x.status = 'cancelled';
      x.decision = 'refunded';
      x.notified.push('cancelled');
    });
    notify('shipping', 'Pickup missed — order cancelled', `You didn’t collect ${p.title} in time, so the seller cancelled. ${money(amt)} is back in your balance.`, `/order/${p.id}`);
    return;
  }
  if (now >= pk.readyAt && p.status !== 'ready_for_pickup') {
    useGame.setState((s) => {
      const x = s.purchases.find((y) => y.id === p.id)!;
      x.status = 'ready_for_pickup';
      x.notified.push('ready_for_pickup');
    });
    if (!quiet) notify('shipping', '📍 Ready for pickup', `${p.title} is ready in ${pk.place}. Collect it within 2 hours from your order page.`, `/order/${p.id}`);
  }
}

/** Why the player can't collect this order right now (null if they can). */
export function pickupBlockedNow(p: Purchase, now = simNow()): string | null {
  if (!p.pickup) return 'This order ships.';
  if (p.pickup.pickedUpAt !== undefined || p.status === 'delivered') return 'You already picked this up.';
  if (p.status === 'cancelled') return 'This order was cancelled.';
  if (now < p.pickup.readyAt) return 'The seller hasn’t got it ready yet.';
  if (now >= p.pickup.by) return 'The pickup window has passed.';
  return null;
}

/** The player goes and collects a local-pickup order. */
export function pickUpOrder(purchaseId: string): { ok: boolean; error?: string } {
  const now = simNow();
  const p = useGame.getState().purchases.find((x) => x.id === purchaseId);
  if (!p) return { ok: false, error: 'Order not found.' };
  const why = pickupBlockedNow(p, now);
  if (why) return { ok: false, error: why };
  useGame.setState((s) => {
    const x = s.purchases.find((y) => y.id === purchaseId)!;
    x.pickup!.pickedUpAt = now;
    x.timeline = { ...x.timeline, inTransit: now, outForDelivery: now, delivered: now };
    x.status = 'delivered';
    x.notified.push('delivered');
  });
  notify('delivered', '📦 You picked it up! Unbox it now.', p.title, `/unbox/${p.id}`, { toast: false });
  scheduleSellerFeedback(useGame.getState().purchases.find((y) => y.id === p.id) as Purchase, now);
  return { ok: true };
}
