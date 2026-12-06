import { useGame } from './game';
import type { FeedbackEntry } from './types';

const ME = 'me';

/** The sale a buyer's feedback on one of the player's sales belongs to (from its id). */
function saleIdOf(id: string): string {
  if (id.startsWith('fbneg')) return id.slice(5);
  if (id.startsWith('fbx')) return id.slice(3);
  return id.slice(2);
}

/**
 * One-time fixes for saves made by older versions of BotBay. Each repair is idempotent, so it
 * is safe to run on every boot.
 */
export function repairSave(): void {
  const st = useGame.getState();
  const seen = new Set<string>();
  const negFor = new Set(st.feedback.filter((f) => f.id.startsWith('fbneg')).map((f) => f.id.slice(5)));
  const kept: FeedbackEntry[] = [];
  for (const f of st.feedback) {
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    if (f.to === ME && f.role === 'buyer') {
      // a seller rated the player as a buyer: only for a real purchase from that seller
      const p = st.purchases.find((x) => `fbs${x.id}` === f.id);
      if (!p || p.sellerId !== f.from) continue;
    } else if (f.to === ME && f.role === 'seller') {
      // a buyer rated the player as a seller: only that sale's buyer, once
      const sale = st.sales.find((x) => x.id === saleIdOf(f.id));
      if (sale && sale.buyerId !== f.from) continue;
      if (sale && f.rating === 'positive' && negFor.has(sale.id)) continue;
    }
    kept.push(f);
  }
  if (kept.length !== st.feedback.length) useGame.setState({ feedback: kept });

  // the old pay-a-percentage-when-it-sells ads are gone: promotions are now paid packages
  if (st.listings.some((l) => !l.promo && (l.promoted || l.promoRate))) {
    useGame.setState((s) => {
      for (const l of s.listings) {
        if (l.promo) continue;
        l.promoted = false;
        l.promoRate = 0;
      }
    });
  }
}
