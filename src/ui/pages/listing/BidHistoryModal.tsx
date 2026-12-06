import type { Listing } from '../../../sim/types';
import { auctionFor } from '../../../sim/market';
import { getBot } from '../../../bots/botGen';
import { ME } from '../../../sim/auction';
import { useNow } from '../../../store/clock';
import { Modal } from '../../components/ui';
import { money, dateTime } from '../../format';

function mask(handle: string): string {
  return handle.length <= 2 ? `${handle[0]}***` : `${handle[0]}***${handle[handle.length - 1]}`;
}

export function BidHistoryModal({ L, open, onClose }: { L: Listing; open: boolean; onClose: () => void }) {
  const now = useNow(1000);
  if (!open) return null;
  const a = auctionFor(L, now);
  const rows = [...a.history].reverse();
  return (
    <Modal open={open} onClose={onClose} title="Bid history" size="md">
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-surface-2 p-2">
          <div className="text-xs text-fg-3">Bidders</div>
          <div className="font-bold">{a.bidders}</div>
        </div>
        <div className="rounded-xl bg-surface-2 p-2">
          <div className="text-xs text-fg-3">Bids</div>
          <div className="font-bold">{a.bidCount}</div>
        </div>
        <div className="rounded-xl bg-surface-2 p-2">
          <div className="text-xs text-fg-3">Starting bid</div>
          <div className="font-bold">{money(L.price)}</div>
        </div>
      </div>
      <p className="mb-3 text-xs text-fg-3">Bidder identities are partially hidden. Automatic (proxy) bids are placed on a bidder’s behalf up to their maximum.</p>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-fg-3">No bids yet. Be the first!</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-fg-3">
            <tr>
              <th className="py-1.5 font-semibold">Bidder</th>
              <th className="py-1.5 font-semibold">Bid amount</th>
              <th className="py-1.5 text-right font-semibold">Bid time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const b = r.bidder === ME ? null : getBot(r.bidder);
              return (
                <tr key={i} className="border-t border-line">
                  <td className="py-2">{r.bidder === ME ? <strong>You</strong> : `${mask(b?.handle ?? '?')} (${b?.feedbackScore ?? 0})`}</td>
                  <td className="py-2 font-semibold tabular-nums">{money(r.amount)}</td>
                  <td className="py-2 text-right text-xs text-fg-3">{dateTime(r.t)}</td>
                </tr>
              );
            })}
            <tr className="border-t border-line text-fg-3">
              <td className="py-2">Starting price</td>
              <td className="py-2 tabular-nums">{money(L.price)}</td>
              <td className="py-2 text-right text-xs">{dateTime(L.start)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </Modal>
  );
}
