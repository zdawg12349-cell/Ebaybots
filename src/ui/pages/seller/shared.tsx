import { useState } from 'react';
import { Award, TrendingUp, Sprout, AlertTriangle } from 'lucide-react';
import { toast } from '../../../store/game';
import { revisePrice, togglePromote, sendOfferToWatchers } from '../../../sell/sell';
import type { UserListing } from '../../../sim/types';
import type { SaleStatus } from '../../../store/types';
import { Modal, Field } from '../../components/ui';
import { money, cx } from '../../format';

export const LEVEL_META = {
  top: { label: 'Top Rated', cls: 'bg-bb-teal/15 text-bb-teal', icon: Award, help: 'Fast shipping, no defects and lots of sales. Highest selling limits and a search boost.' },
  above: { label: 'Above standard', cls: 'bg-bb-green/15 text-bb-green', icon: TrendingUp, help: 'Good standing. Keep shipping on time to reach Top Rated.' },
  new: { label: 'New seller', cls: 'bg-surface-3 text-fg-2', icon: Sprout, help: 'Complete 3 sales to get your first seller rating.' },
  below: { label: 'Below standard', cls: 'bg-bb-red/15 text-bb-red', icon: AlertTriangle, help: 'Too many late shipments, cancellations, claims or negative feedback. Selling limits are lowered.' },
} as const;

export function SellerLevelBadge({ level }: { level: keyof typeof LEVEL_META }) {
  const m = LEVEL_META[level];
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold', m.cls)} title={m.help}>
      <m.icon size={12} /> {m.label}
    </span>
  );
}

export const SALE_STATUS: Record<SaleStatus, { label: string; cls: string }> = {
  awaiting_shipment: { label: 'Awaiting shipment', cls: 'bg-bb-orange/15 text-bb-orange' },
  shipped: { label: 'Shipped', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  delivered: { label: 'Delivered', cls: 'bg-bb-teal/15 text-bb-teal' },
  completed: { label: 'Completed', cls: 'bg-bb-green/15 text-bb-green' },
  claim: { label: 'Return / claim open', cls: 'bg-bb-red/15 text-bb-red' },
  returned: { label: 'Returned & refunded', cls: 'bg-surface-3 text-fg-2' },
  cancelled: { label: 'Cancelled', cls: 'bg-surface-3 text-fg-2' },
};

export function SaleStatusBadge({ status }: { status: SaleStatus }) {
  const m = SALE_STATUS[status];
  return <span className={cx('badge', m.cls)}>{m.label}</span>;
}

function moneyInput(v: string) {
  return v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
}

/** Revise the Buy It Now price. */
export function ReviseModal({ L, open, onClose }: { L: UserListing; open: boolean; onClose: () => void }) {
  const [price, setPrice] = useState(String(L.price));
  const [err, setErr] = useState('');
  const save = () => {
    const r = revisePrice(L.id, Number(price));
    if (!r.ok) return setErr(r.error ?? 'Invalid price');
    toast('Price updated', `${L.title} is now ${money(Number(price))}.${Number(price) < L.price ? ' Watchers get a price-drop alert.' : ''}`, 'success');
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Revise price"
      size="sm"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={save}>
            Save price
          </button>
        </>
      }
    >
      <p className="mb-3 line-clamp-2 text-sm text-fg-2">{L.title}</p>
      <Field label="Buy It Now price" error={err} htmlFor={`rev-${L.id}`} hint={`Currently ${money(L.price)}`}>
        <input
          id={`rev-${L.id}`}
          data-autofocus
          className="input tabular-nums"
          inputMode="decimal"
          value={price}
          onChange={(e) => (setPrice(moneyInput(e.target.value)), setErr(''))}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
      </Field>
    </Modal>
  );
}

/** Set or remove the promoted-listing ad rate. */
export function PromoteModal({ L, open, onClose }: { L: UserListing; open: boolean; onClose: () => void }) {
  const [rate, setRate] = useState(L.promoted ? L.promoRate : 5);
  const price = L.format === 'bin' ? L.price : Math.max(L.price, L.reserve);
  const save = (r: number) => {
    togglePromote(L.id, r);
    toast(r > 0 ? `Promoted at ${r}%` : 'Promotion removed', L.title, 'success');
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Promoted listing"
      size="sm"
      footer={
        <>
          {L.promoted && (
            <button className="btn-ghost mr-auto text-bb-red" onClick={() => save(0)}>
              Stop promoting
            </button>
          )}
          <button className="btn-primary" onClick={() => save(rate)}>
            {L.promoted ? 'Update rate' : 'Promote'}
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-fg-2">Promoted listings show as “Sponsored” higher in search and on similar items. You pay the ad rate only when it sells.</p>
      <label className="label" htmlFor={`promo-${L.id}`}>
        Ad rate: {rate}% (≈{money((price * rate) / 100)} if it sells at {money(price)})
      </label>
      <input id={`promo-${L.id}`} data-autofocus type="range" min={2} max={15} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="w-full accent-bb-violet" />
      <div className="flex justify-between text-[11px] text-fg-3">
        <span>2%</span>
        <span>Suggested 5–8%</span>
        <span>15%</span>
      </div>
    </Modal>
  );
}

/** One-time discount to everyone watching. */
export function WatchersOfferModal({ L, open, onClose }: { L: UserListing; open: boolean; onClose: () => void }) {
  const [price, setPrice] = useState(String(Math.round(L.price * 0.9 * 100) / 100));
  const [err, setErr] = useState('');
  const send = () => {
    const r = sendOfferToWatchers(L.id, Number(price));
    if (!r.ok) return setErr(r.error ?? 'Invalid');
    onClose();
  };
  const off = L.price > 0 ? Math.round((1 - Number(price) / L.price) * 100) : 0;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Send offer to watchers"
      size="sm"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={send} disabled={!L.watcherIds.length}>
            Send offer
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-fg-2">
        {L.watcherIds.length ? `${L.watcherIds.length} bot${L.watcherIds.length === 1 ? ' is' : 's are'} watching.` : 'No one is watching yet.'} Send them a one-time discount: the first to accept buys
        it. The offer expires in 20 minutes.
      </p>
      <Field label="Offer price" error={err} htmlFor={`wo-${L.id}`} hint={Number(price) > 0 && off > 0 ? `${off}% off ${money(L.price)}` : `Listed at ${money(L.price)}`}>
        <input id={`wo-${L.id}`} data-autofocus className="input tabular-nums" inputMode="decimal" value={price} onChange={(e) => (setPrice(moneyInput(e.target.value)), setErr(''))} />
      </Field>
    </Modal>
  );
}
