import { round2 } from '../pricing/market';
import { useGame, simNow } from '../store/game';
import type { UserListing } from '../sim/types';

/*
 * Automatic answers to Best Offers, like the auto-accept / auto-decline settings real
 * marketplaces give sellers. A listing can have its own amounts (set on the Sell form or on the
 * listing page); otherwise the store-wide rules in Seller Hub › Offers apply, as a share of the
 * listing's current price. Offers between the two still wait for the player.
 */

/** Store-wide choices: auto-accept offers at or above N% of the price (0 = off). */
export const ACCEPT_PCTS = [0, 95, 90, 85, 80];
/** Store-wide choices: auto-decline offers below N% of the price (0 = off). */
export const DECLINE_PCTS = [0, 50, 60, 70, 75];

export interface OfferThresholds {
  /** offers at or above this are accepted (0 = never automatically) */
  accept: number;
  /** offers below this are declined (0 = never automatically) */
  decline: number;
  acceptFrom: 'listing' | 'store' | null;
  declineFrom: 'listing' | 'store' | null;
}

/** What this listing's offers are answered with right now. */
export function offerThresholds(L: Pick<UserListing, 'price' | 'autoAccept' | 'autoDecline'>): OfferThresholds {
  const rules = useGame.getState().settings.offerRules;
  const storeAccept = rules?.acceptPct ? round2((L.price * rules.acceptPct) / 100) : 0;
  const storeDecline = rules?.declinePct ? round2((L.price * rules.declinePct) / 100) : 0;
  const accept = L.autoAccept > 0 ? L.autoAccept : storeAccept;
  const decline = L.autoDecline > 0 ? L.autoDecline : storeDecline;
  return {
    accept,
    // never decline an offer that would be accepted
    decline: accept > 0 && decline >= accept ? 0 : decline,
    acceptFrom: L.autoAccept > 0 ? 'listing' : storeAccept ? 'store' : null,
    declineFrom: L.autoDecline > 0 ? 'listing' : storeDecline ? 'store' : null,
  };
}

export function setOfferRules(acceptPct: number, declinePct: number): { ok: boolean; error?: string } {
  if (!ACCEPT_PCTS.includes(acceptPct) || !DECLINE_PCTS.includes(declinePct)) return { ok: false, error: 'Pick one of the options.' };
  if (acceptPct && declinePct && declinePct >= acceptPct) return { ok: false, error: 'Auto-decline must be lower than auto-accept.' };
  useGame.setState((s) => {
    s.settings.offerRules = { acceptPct, declinePct };
  });
  return { ok: true };
}

/** This listing's own amounts (0 clears one, so the store-wide rule applies). */
export function setListingAutoOffers(id: string, accept: number, decline: number): { ok: boolean; error?: string } {
  const L = useGame.getState().listings.find((l) => l.id === id);
  if (!L || L.status !== 'active' || L.format !== 'bin' || simNow() >= L.end) return { ok: false, error: 'Only active Buy It Now listings.' };
  if (!L.acceptsOffers) return { ok: false, error: 'This listing doesn’t accept offers.' };
  accept = round2(Math.max(0, accept || 0));
  decline = round2(Math.max(0, decline || 0));
  if (accept && accept >= L.price) return { ok: false, error: 'Auto-accept must be below your price.' };
  if (decline && decline >= L.price) return { ok: false, error: 'Auto-decline must be below your price.' };
  if (accept && decline && decline >= accept) return { ok: false, error: 'Auto-decline must be lower than auto-accept.' };
  useGame.setState((s) => {
    const x = s.listings.find((l) => l.id === id)!;
    x.autoAccept = accept;
    x.autoDecline = decline;
  });
  return { ok: true };
}
