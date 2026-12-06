import type { Case } from '../store/types';

/** Human status for a case, worded from the player's side (buyer return vs. claim against them). */
export function caseStatusLabel(c: Pick<Case, 'role' | 'status' | 'refundAmount' | 'sellerStance'>): string {
  const buyer = c.role === 'buyer';
  switch (c.status) {
    case 'open':
      return buyer ? 'Waiting for the seller' : 'Respond to the buyer';
    case 'seller_responded':
      if (buyer) return c.sellerStance === 'partial' ? 'Seller offered a partial refund' : 'Seller declined';
      return 'Waiting for the buyer';
    case 'escalated':
      return 'BotBay is reviewing';
    case 'awaiting_return':
      return buyer ? 'Ship the item back' : 'Buyer is sending it back';
    case 'return_shipped':
      return 'Return on its way';
    case 'closed_refunded':
      return buyer ? 'Closed: refunded' : 'Closed: buyer refunded';
    case 'closed_denied':
      return buyer ? 'Closed: denied' : 'Closed: in your favor';
    case 'closed_buyer_kept':
      return c.refundAmount > 0 ? 'Closed: partial refund' : buyer ? 'Closed by you' : 'Closed by the buyer';
  }
}

/** Did the player come out ahead? (undefined while open) */
export function caseOutcomeForMe(c: Pick<Case, 'role' | 'status' | 'refundAmount' | 'decision'>): boolean | undefined {
  if (!c.status.startsWith('closed')) return undefined;
  if (c.decision) return c.role === 'buyer' ? c.decision.valid : !c.decision.valid;
  if (c.status === 'closed_refunded') return c.role === 'buyer';
  if (c.status === 'closed_denied') return c.role === 'seller';
  return undefined;
}

/** Money that actually changed hands when the case closed. */
export function caseRefunded(c: Pick<Case, 'status' | 'refundAmount'>): number {
  return c.status === 'closed_refunded' || (c.status === 'closed_buyer_kept' && c.refundAmount > 0) ? c.refundAmount : 0;
}
